using System.Net;
using System.Net.Http.Json;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Mvc.Testing;
using Microsoft.Data.Sqlite;
using Microsoft.EntityFrameworkCore;
using Microsoft.EntityFrameworkCore.Infrastructure;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Hosting;

namespace UpiReport.Tests;

/// <summary>Runs the real API with an in-memory SQLite database and a fake Anthropic server.</summary>
public class ApiFactory : WebApplicationFactory<Program>
{
    readonly SqliteConnection connection = new("DataSource=:memory:");
    public FakeAnthropic Anthropic { get; } = new();

    protected override void ConfigureWebHost(IWebHostBuilder builder)
    {
        connection.Open();
        builder.UseEnvironment("Development");
        builder.UseSetting("Anthropic:ApiKey", "test-key");
        builder.UseSetting("Database:MigrateAtStart", "false");
        builder.ConfigureServices(services =>
        {
            foreach (var d in services.Where(d => d.ServiceType == typeof(DbContextOptions<Db>)
                || d.ServiceType == typeof(IDbContextOptionsConfiguration<Db>)).ToList()) services.Remove(d);
            services.AddDbContext<Db>(o => o.UseSqlite(connection));
            services.AddHttpClient("anthropic").ConfigurePrimaryHttpMessageHandler(() => Anthropic);
        });
    }

    protected override IHost CreateHost(IHostBuilder builder)
    {
        var host = base.CreateHost(builder);
        using var scope = host.Services.CreateScope();
        scope.ServiceProvider.GetRequiredService<Db>().Database.EnsureCreated();
        return host;
    }

    protected override void Dispose(bool disposing)
    {
        base.Dispose(disposing);
        if (disposing) connection.Dispose();
    }
}

public class FakeAnthropic : HttpMessageHandler
{
    public List<string> Requests { get; } = [];
    public string Answer { get; set; } = "Fake answer";

    protected override async Task<HttpResponseMessage> SendAsync(HttpRequestMessage request, CancellationToken cancel)
    {
        Requests.Add(await request.Content!.ReadAsStringAsync(cancel));
        return new(HttpStatusCode.OK) { Content = JsonContent.Create(new { content = new[] { new { type = "text", text = Answer } } }) };
    }

    protected override void Dispose(bool disposing) { /* Shared by several clients in one test. */ }
}
