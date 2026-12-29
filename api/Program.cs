using System.Security.Claims;
using System.Text.Json;
using System.Threading.RateLimiting;
using Microsoft.AspNetCore.DataProtection;
using Microsoft.AspNetCore.Identity;
using Microsoft.EntityFrameworkCore;
using UpiReport;

var builder = WebApplication.CreateBuilder(args);
// Azure SQL can drop a connection for a moment, so failed commands are tried again.
builder.Services.AddDbContext<Db>(o => o.UseSqlServer(builder.Configuration.GetConnectionString("Db"), sql => sql.EnableRetryOnFailure()));
builder.Services.AddAuthorization();
builder.Services.AddIdentityApiEndpoints<IdentityUser>(o =>
{
    o.User.RequireUniqueEmail = true;
    o.Password.RequiredLength = 8;
    // Five wrong passwords lock the account for five minutes.
    o.Lockout.MaxFailedAccessAttempts = 5;
    o.Lockout.DefaultLockoutTimeSpan = TimeSpan.FromMinutes(5);
}).AddEntityFrameworkStores<Db>();
builder.Services.ConfigureApplicationCookie(o =>
{
    o.Cookie.HttpOnly = true;
    o.Cookie.SameSite = SameSiteMode.Strict;
    // Plain HTTP is only for local development.
    o.Cookie.SecurePolicy = builder.Environment.IsDevelopment() ? CookieSecurePolicy.SameAsRequest : CookieSecurePolicy.Always;
});
// Sign-in cookies are protected with these keys. If they were lost on a restart, everyone would be signed out.
if (builder.Configuration["KeyFolder"] is { Length: > 0 } keyFolder)
    builder.Services.AddDataProtection().SetApplicationName("UpiReport").PersistKeysToFileSystem(new DirectoryInfo(keyFolder));
// How soon other devices notice a deleted account or a changed password.
builder.Services.Configure<SecurityStampValidatorOptions>(o => o.ValidationInterval = TimeSpan.FromMinutes(5));
// 5,000 transactions fit well within this.
builder.WebHost.ConfigureKestrel(o => o.Limits.MaxRequestBodySize = 5 * 1024 * 1024);
builder.Services.AddHttpClient("anthropic", c =>
{
    c.BaseAddress = new Uri("https://api.anthropic.com");
    c.Timeout = TimeSpan.FromSeconds(60);
});
builder.Services.AddRateLimiter(o =>
{
    o.RejectionStatusCode = StatusCodes.Status429TooManyRequests;
    o.AddPolicy("ask", c => RateLimitPartition.GetFixedWindowLimiter(
        c.User.FindFirstValue(ClaimTypes.NameIdentifier) ?? "anonymous",
        _ => new FixedWindowRateLimiterOptions { PermitLimit = 10, Window = TimeSpan.FromHours(1) }));
    // Sign-in is limited by address, because there is no user yet. Many phones can share one address, so this is not very low.
    o.AddPolicy("auth", c => RateLimitPartition.GetFixedWindowLimiter(
        Security.AddressKey(c.Connection.RemoteIpAddress),
        _ => new FixedWindowRateLimiterOptions { PermitLimit = 20, Window = TimeSpan.FromMinutes(1) }));
    o.AddPolicy("api", c => RateLimitPartition.GetFixedWindowLimiter(
        c.User.FindFirstValue(ClaimTypes.NameIdentifier) ?? Security.AddressKey(c.Connection.RemoteIpAddress),
        _ => new FixedWindowRateLimiterOptions { PermitLimit = 300, Window = TimeSpan.FromMinutes(1) }));
});

var app = builder.Build();
if (!app.Environment.IsDevelopment())
{
    app.UseExceptionHandler(e => e.Run(c => Results.Problem("Something went wrong. Please try again.").ExecuteAsync(c)));
    app.UseHsts();
}
app.UseSecurityHeaders();
app.UseWebApp();
app.UseAuthentication();
app.UseAuthorization();
app.UseRateLimiter();

// On a developer's PC the database is updated at start. In production, run the reviewed SQL script instead (see DEPLOY.md).
if (app.Configuration.GetValue<bool>("Database:MigrateAtStart"))
{
    using var scope = app.Services.CreateScope();
    var database = scope.ServiceProvider.GetRequiredService<Db>().Database;
    if (!database.GetMigrations().Any())
        throw new InvalidOperationException("There is no database migration yet. In the api folder, run: dotnet ef migrations add Initial");
    database.Migrate();
}

app.MapGet("/healthz", () => "ok");
app.MapGroup("/auth").RequireRateLimiting("auth").MapIdentityApi<IdentityUser>();
app.MapPost("/auth/logout", async (SignInManager<IdentityUser> signIn) =>
{
    await signIn.SignOutAsync();
    return Results.NoContent();
}).RequireAuthorization();

var api = app.MapGroup("/api").RequireAuthorization().RequireRateLimiting("api");

// Needs the password again, so an unlocked phone is not enough to delete an account.
api.MapPost("/account/delete", async (DeleteAccount request, SignInManager<IdentityUser> signIn, ClaimsPrincipal principal) =>
{
    var user = await signIn.UserManager.GetUserAsync(principal);
    if (user is null) return Results.Unauthorized();
    var check = await signIn.CheckPasswordSignInAsync(user, request.Password ?? "", lockoutOnFailure: true);
    if (check.IsLockedOut) return Problem400("Too many wrong passwords. Try again in five minutes.");
    if (!check.Succeeded) return Problem400("That password is not correct. Your account was not deleted.");
    var deleted = await signIn.UserManager.DeleteAsync(user);
    if (!deleted.Succeeded) return Results.Problem("Your account could not be deleted. Please try again.", statusCode: 500);
    await signIn.SignOutAsync();
    return Results.NoContent();
}).RequireRateLimiting("auth");

api.MapGet("/transactions", async (Db db, ClaimsPrincipal user) =>
{
    var id = UserId(user);
    var mine = await db.Txns.AsNoTracking().Where(t => t.UserId == id).OrderByDescending(t => t.Date).ThenByDescending(t => t.Time).ThenByDescending(t => t.Id).ToListAsync();
    return mine.Select(TxnView.From);
});

api.MapPost("/transactions", async (List<NewTxn?> items, Db db, ClaimsPrincipal user) =>
{
    if (items.Count > Transactions.MaxPerUpload)
        return Problem400($"Upload at most {Transactions.MaxPerUpload} transactions at a time.");
    if (!items.All(Transactions.IsValid)) return Problem400("Some transactions are not valid.");

    var id = UserId(user);
    var saved = await db.Txns.AsNoTracking().Where(t => t.UserId == id).ToListAsync();
    var fresh = Transactions.Plan(id, items!, saved);
    if (saved.Count + fresh.Count > Transactions.MaxPerUser) return Problem400($"An account can hold {Transactions.MaxPerUser} transactions.");
    db.Txns.AddRange(fresh);
    try { await db.SaveChangesAsync(); }
    catch (DbUpdateException) { return Results.Problem("Another upload was running. Please try again.", statusCode: 409); }
    return Results.Ok(new { added = fresh.Count, skipped = items.Count - fresh.Count });
});

api.MapPatch("/transactions/{txnId:int}", async (int txnId, Label label, Db db, ClaimsPrincipal user) =>
{
    if (label.Category is null || !Categories.All.Contains(label.Category) || label.Note is { Length: > 300 })
        return Problem400("That category or note is not valid.");
    var id = UserId(user);
    var txn = await db.Txns.FirstOrDefaultAsync(t => t.Id == txnId && t.UserId == id);
    if (txn is null) return Results.NotFound();

    // A corrected category also applies to the payee's other payments. A note stays on this one.
    if (txn.Category != label.Category && !Transactions.IsMasked(txn.Payee))
    {
        foreach (var other in (await db.Txns.Where(t => t.UserId == id && t.IsCredit == txn.IsCredit).ToListAsync())
            .Where(t => Transactions.SamePayee(t, txn.Payee, txn.IsCredit)))
            if (other.Id != txn.Id) other.Category = label.Category;
    }

    // Adding only a note does not count as checking the category.
    txn.Reviewed = txn.Reviewed || label.Done || txn.Category != label.Category;
    (txn.Category, txn.Note) = (label.Category, label.Note);
    await db.SaveChangesAsync();
    return Results.NoContent();
});

api.MapDelete("/transactions", async (Db db, ClaimsPrincipal user) =>
{
    var id = UserId(user);
    await db.Txns.Where(t => t.UserId == id).ExecuteDeleteAsync();
    return Results.NoContent();
});

api.MapGet("/budget", async (Db db, ClaimsPrincipal user) =>
{
    var id = UserId(user);
    return new Budget((await db.Settings.AsNoTracking().FirstOrDefaultAsync(s => s.UserId == id))?.MonthlyBudget);
});

api.MapPut("/budget", async (Budget budget, Db db, ClaimsPrincipal user) =>
{
    if (budget.Monthly is <= 0 or >= 100_000_000) return Problem400("Enter a budget above zero, or leave it empty.");
    var id = UserId(user);
    var settings = await db.Settings.FirstOrDefaultAsync(s => s.UserId == id);
    if (settings is null) db.Settings.Add(settings = new UserSettings { UserId = id });
    settings.MonthlyBudget = budget.Monthly;
    await db.SaveChangesAsync();
    return Results.NoContent();
});

api.MapPost("/ask", async (Ask ask, Db db, ClaimsPrincipal user, IHttpClientFactory http, IConfiguration config, CancellationToken cancel) =>
{
    if (!ask.Consent) return Problem400("Agree to send your totals and question before you ask.");
    if (string.IsNullOrWhiteSpace(ask.Question) || ask.Question.Length > 300) return Problem400("Enter a question of up to 300 characters.");

    var id = UserId(user);
    var saved = await db.Txns.AsNoTracking().Where(t => t.UserId == id).ToListAsync(cancel);
    if (Asking.BlockReason(ask.Question, saved) is { } reason) return Problem400(reason);

    var key = config["Anthropic:ApiKey"];
    if (string.IsNullOrEmpty(key)) return Results.Problem("AI answers are not set up on this server.", statusCode: 503);

    var report = SpendingReport.Build(saved, DateOnly.FromDateTime(DateTime.UtcNow.AddHours(5.5))); // Today in India.
    using var request = new HttpRequestMessage(HttpMethod.Post, "/v1/messages");
    request.Headers.Add("x-api-key", key);
    request.Headers.Add("anthropic-version", "2023-06-01");
    request.Content = JsonContent.Create(Asking.RequestBody(config["Anthropic:Model"] ?? "claude-haiku-5-5", ask.Question, report));
    try
    {
        using var response = await http.CreateClient("anthropic").SendAsync(request, cancel);
        if (!response.IsSuccessStatusCode)
        {
            app.Logger.LogWarning("Anthropic API returned {Status}", (int)response.StatusCode);
            return Results.Problem("The AI service failed. Try again later.", statusCode: 502);
        }
        var answer = Asking.AnswerText(await response.Content.ReadFromJsonAsync<JsonElement>(cancel));
        return Results.Ok(new { answer, unverified = AnswerCheck.Unverified(answer, ask.Question, report) });
    }
    catch (Exception e) when (!cancel.IsCancellationRequested && e is HttpRequestException or TaskCanceledException or JsonException)
    {
        return Results.Problem("The AI service could not be reached. Try again later.", statusCode: 502);
    }
}).RequireRateLimiting("ask");

app.MapWebApp();
app.Run();

static string UserId(ClaimsPrincipal user) => user.FindFirstValue(ClaimTypes.NameIdentifier)!;
static IResult Problem400(string detail) => Results.Problem(detail, statusCode: StatusCodes.Status400BadRequest);

public partial class Program;
