using Microsoft.AspNetCore.HttpOverrides;
using RemoteDesk.SignalingServer.Connections;
using RemoteDesk.SignalingServer.Controllers;
using RemoteDesk.SignalingServer.Security;
using RemoteDesk.SignalingServer.Services;

var builder = WebApplication.CreateBuilder(args);

builder.Services.Configure<SignalingOptions>(builder.Configuration.GetSection(SignalingOptions.Section));
builder.Services.AddSingleton(TimeProvider.System);
builder.Services.AddSingleton<PeerRegistry>();
builder.Services.AddSingleton<IceServerProvider>();
builder.Services.AddSingleton<SlidingWindowLimiter>();
builder.Services.AddSingleton<SignalingConnectionHandler>();

var app = builder.Build();

if (app.Configuration.GetValue<bool>($"{SignalingOptions.Section}:TrustForwardedHeaders"))
{
    // Behind a TLS reverse proxy (Caddy/nginx/Traefik) so rate limiting sees the real client IP.
    var fwd = new ForwardedHeadersOptions { ForwardedHeaders = ForwardedHeaders.XForwardedFor | ForwardedHeaders.XForwardedProto };
    fwd.KnownIPNetworks.Clear();
    fwd.KnownProxies.Clear();
    app.UseForwardedHeaders(fwd);
}

app.UseWebSockets(new WebSocketOptions { KeepAliveInterval = TimeSpan.FromSeconds(20) });
app.MapSignalingEndpoints();

app.Run();

public partial class Program;
