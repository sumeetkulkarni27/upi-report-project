using System.Net;
using System.Net.Sockets;
using System.Text.RegularExpressions;
using Microsoft.AspNetCore.StaticFiles;

namespace UpiReport;

public record DeleteAccount(string? Password);

public static partial class Security
{
    /// <summary>One home usually has a whole IPv6 /64 network, so all of it counts as one address.</summary>
    public static string AddressKey(IPAddress? address)
    {
        if (address is null) return "unknown";
        if (address.IsIPv4MappedToIPv6) address = address.MapToIPv4();
        return address.AddressFamily == AddressFamily.InterNetworkV6
            ? Convert.ToHexString(address.GetAddressBytes(), 0, 8) : address.ToString();
    }

    public static void UseSecurityHeaders(this WebApplication app) => app.Use((context, next) =>
    {
        var headers = context.Response.Headers;
        // Angular adds component styles to the page, which needs 'unsafe-inline' for styles only. Scripts must be our own files.
        headers.ContentSecurityPolicy = "default-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data:; " +
            "object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'none'";
        headers.XContentTypeOptions = "nosniff";
        headers["Referrer-Policy"] = "no-referrer";
        headers["Permissions-Policy"] = "camera=(), microphone=(), geolocation=()";
        // Spending data must not stay in a shared computer's browser cache.
        if (context.Request.Path.StartsWithSegments("/api") || context.Request.Path.StartsWithSegments("/auth"))
            headers.CacheControl = "no-store";
        return next(context);
    });

    static readonly StaticFileOptions WebFiles = new()
    {
        OnPrepareResponse = c => c.Context.Response.Headers.CacheControl =
            HashedName().IsMatch(c.File.Name) ? "public, max-age=31536000, immutable" : "no-cache",
    };

    /// <summary>Serves the built Angular app from wwwroot. During development, "npm start" serves it instead.</summary>
    public static void UseWebApp(this WebApplication app)
    {
        WebFiles.ContentTypeProvider = new FileExtensionContentTypeProvider { Mappings = { [".mjs"] = "text/javascript" } };
        app.UseDefaultFiles();
        app.UseStaticFiles(WebFiles);
    }

    public static void MapWebApp(this WebApplication app)
    {
        app.MapFallback("/api/{**rest}", () => Results.NotFound());
        app.MapFallback("/auth/{**rest}", () => Results.NotFound());
        if (app.Environment.WebRootFileProvider.GetFileInfo("index.html").Exists) app.MapFallbackToFile("index.html", WebFiles);
    }

    [GeneratedRegex(@"-[A-Z0-9]{8}\.\w+$")]
    private static partial Regex HashedName();
}
