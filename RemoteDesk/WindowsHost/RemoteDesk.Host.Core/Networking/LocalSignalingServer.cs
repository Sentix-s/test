using System.Collections.Concurrent;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.StaticFiles;
using Microsoft.Extensions.FileProviders;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using RemoteDesk.Host.Core.Core;
using RemoteDesk.Shared.Constants;
using RemoteDesk.Shared.Crypto;

namespace RemoteDesk.Host.Core.Networking;

/// <summary>
/// The host's built-in LAN signaling endpoint (Kestrel): ws://&lt;pc&gt;:47800/ws and GET /info.
/// It hands every WebSocket to the <see cref="SessionManager"/>. Plain WS is acceptable here because
/// signaling is untrusted by design: the data channel authentication binds both identities to the
/// DTLS fingerprints, so a LAN attacker who rewrites SDP only breaks the connection.
/// </summary>
public sealed class LocalSignalingServer : IAsyncDisposable
{
    private readonly SessionManager _sessions;
    private readonly Func<HostInfoDocument> _info;
    private readonly ILogger _log;
    private readonly ConcurrentDictionary<string, Queue<DateTime>> _attempts = new();
    private WebApplication? _app;

    public LocalSignalingServer(SessionManager sessions, Func<HostInfoDocument> info, ILoggerFactory loggerFactory)
    {
        _sessions = sessions;
        _info = info;
        _log = loggerFactory.CreateLogger<LocalSignalingServer>();
    }

    public int Port { get; private set; }

    /// <summary>
    /// Folder with the browser build of the mobile client (served at http://&lt;pc&gt;:47800/ so an
    /// iPhone can use RemoteDesk in Safari without installing an app). Null = not served.
    /// Defaults to "webclient" next to the executable when that folder exists.
    /// </summary>
    public string? WebClientPath { get; set; } =
        Directory.Exists(Path.Combine(AppContext.BaseDirectory, "webclient")) ? Path.Combine(AppContext.BaseDirectory, "webclient") : null;

    public bool ServesWebClient => WebClientPath is not null && File.Exists(Path.Combine(WebClientPath, "index.html"));
    public bool IsRunning => _app is not null;

    public async Task StartAsync(int port, CancellationToken ct = default)
    {
        if (_app is not null) return;
        var builder = WebApplication.CreateSlimBuilder();
        builder.Logging.ClearProviders();
        builder.WebHost.ConfigureKestrel(k =>
        {
            k.ListenAnyIP(port);
            k.Limits.MaxConcurrentConnections = 32;
            k.Limits.MaxRequestBodySize = 64 * 1024;
        });
        builder.Services.AddRouting();
        var app = builder.Build();
        app.UseWebSockets(new WebSocketOptions { KeepAliveInterval = TimeSpan.FromSeconds(15) });

        app.MapGet("/info", () => Results.Json(_info()));
        if (ServesWebClient) UseWebClient(app, WebClientPath!);
        app.Map(ProtocolConstants.WebSocketPath, async (HttpContext context) =>
        {
            var ip = context.Connection.RemoteIpAddress?.ToString() ?? "?";
            if (!context.WebSockets.IsWebSocketRequest)
            {
                context.Response.StatusCode = 400;
                return;
            }
            if (!AllowAttempt(ip))
            {
                context.Response.StatusCode = 429;
                return;
            }
            using var socket = await context.WebSockets.AcceptWebSocketAsync();
            var channel = new WebSocketSignalingChannel(socket, ip);
            _sessions.Accept(channel);
            await channel.RunAsync(context.RequestAborted);
            // Keep the request alive until the session no longer needs the socket.
            await channel.Completion;
        });

        await app.StartAsync(ct);
        _app = app;
        Port = port;
        _log.LogInformation("LAN signaling listening on port {Port}", port);
    }

    public async Task StopAsync()
    {
        var app = _app;
        _app = null;
        if (app is null) return;
        using (var stopCts = new CancellationTokenSource(TimeSpan.FromSeconds(3))) await app.StopAsync(stopCts.Token);
        await app.DisposeAsync();
    }

    private static void UseWebClient(WebApplication app, string root)
    {
        var files = new PhysicalFileProvider(Path.GetFullPath(root));
        var types = new FileExtensionContentTypeProvider();
        types.Mappings[".mjs"] = "text/javascript";
        types.Mappings[".wasm"] = "application/wasm";
        types.Mappings[".symbols"] = "text/plain";
        types.Mappings[".webmanifest"] = "application/manifest+json";
        app.Use(async (context, next) =>
        {
            context.Response.Headers["X-Content-Type-Options"] = "nosniff";
            context.Response.Headers["Referrer-Policy"] = "no-referrer";
            await next();
        });
        app.UseDefaultFiles(new DefaultFilesOptions { FileProvider = files });
        app.UseStaticFiles(new StaticFileOptions
        {
            FileProvider = files,
            ContentTypeProvider = types,
            OnPrepareResponse = ctx =>
            {
                // The entry files must not be cached so an updated host updates the client too.
                var name = ctx.File.Name;
                ctx.Context.Response.Headers.CacheControl =
                    name is "index.html" or "flutter_bootstrap.js" or "version.json" or "manifest.json" or "main.dart.js"
                        ? "no-cache"
                        : "public, max-age=3600";
            },
        });
    }

    private bool AllowAttempt(string ip)
    {
        var q = _attempts.GetOrAdd(ip, _ => new Queue<DateTime>());
        lock (q)
        {
            var now = DateTime.UtcNow;
            while (q.Count > 0 && now - q.Peek() > TimeSpan.FromMinutes(1)) q.Dequeue();
            if (q.Count >= 20) return false;
            q.Enqueue(now);
            return true;
        }
    }

    public async ValueTask DisposeAsync() => await StopAsync();
}

/// <summary>Public, non-secret description served at GET /info and in the mDNS TXT record.</summary>
public sealed record HostInfoDocument(string HostId, string Name, string HostKey, int Protocol)
{
    public static HostInfoDocument From(Ed25519Identity identity, string name) =>
        new(identity.DeviceId, name, identity.PublicKeyBase64Url, ProtocolConstants.ProtocolVersion);
}
