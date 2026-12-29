using System.Net;
using System.Net.Http.Json;
using System.Text.Json;
using Xunit;

namespace UpiReport.Tests;

public class ApiTests : IDisposable
{
    readonly ApiFactory factory = new();
    public void Dispose() => factory.Dispose();

    static NewTxn Txn(string key, string payee = "Demo Shop", string category = "Uncategorised", decimal amount = 20) =>
        new(key, new DateOnly(2026, 11, 2), payee, amount, false, category, null);

    async Task<HttpClient> SignedIn(string email)
    {
        var client = factory.CreateClient();
        var body = new { email, password = "Test-pass1" };
        (await client.PostAsJsonAsync("/auth/register", body)).EnsureSuccessStatusCode();
        (await client.PostAsJsonAsync("/auth/login?useCookies=true", body)).EnsureSuccessStatusCode();
        return client;
    }

    static async Task<List<TxnView>> List(HttpClient c) => (await c.GetFromJsonAsync<List<TxnView>>("/api/transactions"))!;

    static async Task<(int Added, int Skipped)> Add(HttpClient c, params NewTxn[] items)
    {
        var r = await c.PostAsJsonAsync("/api/transactions", items);
        r.EnsureSuccessStatusCode();
        var json = await r.Content.ReadFromJsonAsync<JsonElement>();
        return (json.GetProperty("added").GetInt32(), json.GetProperty("skipped").GetInt32());
    }

    [Fact]
    public async Task Needs_sign_in_and_sign_out_works()
    {
        Assert.Equal(HttpStatusCode.Unauthorized, (await factory.CreateClient().GetAsync("/api/transactions")).StatusCode);
        var a = await SignedIn("a@example.com");
        Assert.Empty(await List(a));
        await a.PostAsJsonAsync("/auth/logout", new { });
        Assert.Equal(HttpStatusCode.Unauthorized, (await a.GetAsync("/api/transactions")).StatusCode);
    }

    [Fact]
    public async Task Skips_duplicates_in_one_upload_and_across_uploads()
    {
        var a = await SignedIn("a@example.com");
        Assert.Equal((2, 1), await Add(a, Txn("T1"), Txn("T2"), Txn("T1")));
        Assert.Equal((1, 2), await Add(a, Txn("T1"), Txn("t2"), Txn("T3")));
        Assert.Equal(3, (await List(a)).Count);
    }

    [Fact]
    public async Task Users_cannot_see_change_or_delete_each_others_data()
    {
        var a = await SignedIn("a@example.com");
        var b = await SignedIn("b@example.com");
        await Add(a, Txn("T1"));
        Assert.Equal((1, 0), await Add(b, Txn("T1")));
        var id = (await List(a)).Single().Id;
        Assert.Equal(HttpStatusCode.NotFound, (await b.PatchAsJsonAsync($"/api/transactions/{id}", new Label("Food", null))).StatusCode);
        Assert.Equal(HttpStatusCode.NoContent, (await b.DeleteAsync("/api/transactions")).StatusCode);
        Assert.Equal("Uncategorised", (await List(a)).Single().Category);
        Assert.Empty(await List(b));
    }

    [Fact]
    public async Task A_correction_applies_to_older_and_later_payments_to_that_payee()
    {
        var a = await SignedIn("a@example.com");
        await Add(a, Txn("T1", "Demo Shop"), Txn("T2", "DEMO SHOP"), Txn("T3", "Other Shop"));
        var first = (await List(a)).Single(t => t.Payee == "Demo Shop");
        (await a.PatchAsJsonAsync($"/api/transactions/{first.Id}", new Label("Groceries", "weekly"))).EnsureSuccessStatusCode();
        await Add(a, Txn("T4", "Demo Shop"));
        var all = await List(a);
        Assert.Equal(3, all.Count(t => t.Category == "Groceries"));
        Assert.Equal("Uncategorised", all.Single(t => t.Payee == "Other Shop").Category);
        Assert.Equal("weekly", all.Single(t => t.Note != null).Note);
    }

    [Fact]
    public async Task A_correction_to_a_masked_payee_stays_on_one_payment()
    {
        var a = await SignedIn("a@example.com");
        await Add(a, Txn("T1", "XXXXXX1234"), Txn("T2", "XXXXXX1234"));
        await a.PatchAsJsonAsync($"/api/transactions/{(await List(a))[0].Id}", new Label("Rent", null));
        Assert.Single(await List(a), t => t.Category == "Rent");
    }

    [Fact]
    public async Task Only_a_label_or_done_marks_a_payment_as_checked()
    {
        var a = await SignedIn("a@example.com");
        await Add(a, Txn("T1") with { Time = new TimeOnly(21, 5) });
        var t = (await List(a)).Single();
        Assert.Equal(new TimeOnly(21, 5), t.Time!.Value);
        await a.PatchAsJsonAsync($"/api/transactions/{t.Id}", new Label("Uncategorised", "note only"));
        Assert.Equal(false, (await List(a)).Single().Reviewed);
        await a.PatchAsJsonAsync($"/api/transactions/{t.Id}", new Label("Uncategorised", "note only", Done: true));
        Assert.Equal(true, (await List(a)).Single().Reviewed);
    }

    [Fact]
    public async Task Budget_is_saved_per_user_and_can_be_cleared()
    {
        var a = await SignedIn("a@example.com");
        var b = await SignedIn("b@example.com");
        async Task<decimal?> Get(HttpClient c) => (await c.GetFromJsonAsync<Budget>("/api/budget"))!.Monthly;
        Assert.Null(await Get(a));
        (await a.PutAsJsonAsync("/api/budget", new Budget(5000))).EnsureSuccessStatusCode();
        (await a.PutAsJsonAsync("/api/budget", new Budget(6000.5m))).EnsureSuccessStatusCode();
        Assert.Equal<decimal?>(6000.5m, await Get(a));
        Assert.Null(await Get(b));
        Assert.Equal(HttpStatusCode.BadRequest, (await a.PutAsJsonAsync("/api/budget", new Budget(-1))).StatusCode);
        (await a.PutAsJsonAsync("/api/budget", new Budget(null))).EnsureSuccessStatusCode();
        Assert.Null(await Get(a));
    }

    [Fact]
    public async Task Rejects_bad_input()
    {
        var a = await SignedIn("a@example.com");
        foreach (var bad in new[] { Txn("T1", category: "Ramesh Kumar"), Txn("", "x"), Txn("T1", " "), Txn("T1", amount: 0), Txn("T1") with { Date = default } })
            Assert.Equal(HttpStatusCode.BadRequest, (await a.PostAsJsonAsync("/api/transactions", new[] { bad })).StatusCode);
        await Add(a, Txn("T1"));
        var id = (await List(a)).Single().Id;
        Assert.Equal(HttpStatusCode.BadRequest, (await a.PatchAsJsonAsync($"/api/transactions/{id}", new Label("My friend", null))).StatusCode);
    }

    [Fact]
    public async Task Ask_sends_only_totals_and_the_question()
    {
        var a = await SignedIn("a@example.com");
        await Add(a, Txn("SECRETKEY1", "Ramesh Kirana Store", "Groceries", 640) with { Utr = "412345678901" }, Txn("T2", "Self", "Own transfer", 9999));
        await a.PatchAsJsonAsync($"/api/transactions/{(await List(a)).Single(t => t.Amount == 640).Id}", new Label("Groceries", "private words"));

        var r = await a.PostAsJsonAsync("/api/ask", new Ask("How much on groceries?", true));
        Assert.Contains("Fake answer", await r.Content.ReadAsStringAsync());

        var body = JsonDocument.Parse(factory.Anthropic.Requests.Single()).RootElement;
        Assert.Equal("model,max_tokens,system,messages", string.Join(',', body.EnumerateObject().Select(p => p.Name)));
        var content = body.GetProperty("messages")[0].GetProperty("content").GetString()!;
        // SQLite and SQL Server return 640 and 640.00, so whole amounts are compared without zeros.
        Assert.Equal("""
            Report: {"AllMonths":{"Total":640,"Payments":1,"AverageOfFullMonths":null,"Categories":[{"Category":"Groceries","Total":640,"Payments":1,"PercentOfMonth":100}]},"Months":[{"Month":"November 2026","Total":640,"Payments":1,"FirstDay":2,"LastDay":2,"MayBePartial":true,"Categories":[{"Category":"Groceries","Total":640,"Payments":1,"PercentOfMonth":100}]}],"Comparisons":[]}
            Question: How much on groceries?
            """.ReplaceLineEndings("\n"), System.Text.RegularExpressions.Regex.Replace(content, @"(\d)\.0+\b", "$1"));
    }

    [Fact]
    public async Task Ask_needs_consent_and_blocks_payees()
    {
        var a = await SignedIn("a@example.com");
        await Add(a, Txn("T1", "Ramesh Kirana Store"));
        Assert.Equal(HttpStatusCode.BadRequest, (await a.PostAsJsonAsync("/api/ask", new Ask("How much on food?", false))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await a.PostAsJsonAsync("/api/ask", new Ask("What did I pay ramesh?", true))).StatusCode);
        Assert.Empty(factory.Anthropic.Requests);
    }

    [Fact]
    public async Task Ask_is_limited_per_user()
    {
        var a = await SignedIn("a@example.com");
        for (var i = 0; i < 10; i++) Assert.Equal(HttpStatusCode.OK, (await a.PostAsJsonAsync("/api/ask", new Ask("Total?", true))).StatusCode);
        Assert.Equal(HttpStatusCode.TooManyRequests, (await a.PostAsJsonAsync("/api/ask", new Ask("Total?", true))).StatusCode);
        var b = await SignedIn("b@example.com");
        Assert.Equal(HttpStatusCode.OK, (await b.PostAsJsonAsync("/api/ask", new Ask("Total?", true))).StatusCode);
    }

    [Fact]
    public async Task Ask_warns_about_figures_that_are_not_in_the_report()
    {
        var a = await SignedIn("a@example.com");
        await Add(a, Txn("T1", amount: 640));
        factory.Anthropic.Answer = "You spent ₹640, about 100%. Next month expect ₹700.";
        var json = await (await a.PostAsJsonAsync("/api/ask", new Ask("Total?", true))).Content.ReadFromJsonAsync<JsonElement>();
        Assert.Equal("₹700", json.GetProperty("unverified").EnumerateArray().Single().GetString());
    }

    [Fact]
    public async Task Deleting_an_account_needs_the_password_and_removes_only_that_user()
    {
        var a = await SignedIn("a@example.com");
        var b = await SignedIn("b@example.com");
        await Add(a, Txn("T1"));
        await Add(b, Txn("T1"));
        (await a.PutAsJsonAsync("/api/budget", new Budget(5000))).EnsureSuccessStatusCode();

        Assert.Equal(HttpStatusCode.BadRequest, (await a.PostAsJsonAsync("/api/account/delete", new DeleteAccount("Wrong-pass1"))).StatusCode);
        Assert.Equal(HttpStatusCode.BadRequest, (await a.PostAsJsonAsync("/api/account/delete", new DeleteAccount(null))).StatusCode);
        Assert.Equal(1, (await List(a)).Count);

        Assert.Equal(HttpStatusCode.NoContent, (await a.PostAsJsonAsync("/api/account/delete", new DeleteAccount("Test-pass1"))).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await a.GetAsync("/api/transactions")).StatusCode);
        Assert.Equal(HttpStatusCode.Unauthorized, (await a.PostAsJsonAsync("/auth/login?useCookies=true", new { email = "a@example.com", password = "Test-pass1" })).StatusCode);
        Assert.Equal(1, (await List(b)).Count);

        // The same email can start again, and finds nothing left over.
        var again = await SignedIn("a@example.com");
        Assert.Empty(await List(again));
        Assert.Contains("null", await again.GetStringAsync("/api/budget"));
    }

    [Fact]
    public async Task Five_wrong_passwords_lock_the_account()
    {
        await SignedIn("a@example.com");
        var c = factory.CreateClient();
        for (var i = 0; i < 5; i++) await c.PostAsJsonAsync("/auth/login?useCookies=true", new { email = "a@example.com", password = "Wrong-pass1" });
        Assert.Equal(HttpStatusCode.Unauthorized, (await c.PostAsJsonAsync("/auth/login?useCookies=true", new { email = "a@example.com", password = "Test-pass1" })).StatusCode);
    }

    [Fact]
    public async Task Sign_in_attempts_are_limited_per_address()
    {
        var c = factory.CreateClient();
        for (var i = 0; i < 20; i++)
            Assert.Equal(HttpStatusCode.Unauthorized, (await c.PostAsJsonAsync("/auth/login", new { email = $"x{i}@example.com", password = "Wrong-pass1" })).StatusCode);
        Assert.Equal(HttpStatusCode.TooManyRequests, (await c.PostAsJsonAsync("/auth/login", new { email = "y@example.com", password = "Wrong-pass1" })).StatusCode);
    }

    [Fact]
    public async Task Sends_security_headers()
    {
        var r = await factory.CreateClient().GetAsync("/api/transactions");
        Assert.Contains("frame-ancestors 'none'", r.Headers.GetValues("Content-Security-Policy").Single());
        Assert.Contains("no-store", r.Headers.CacheControl!.ToString());
        Assert.Equal(HttpStatusCode.NotFound, (await factory.CreateClient().GetAsync("/api/unknown")).StatusCode);
    }
}
