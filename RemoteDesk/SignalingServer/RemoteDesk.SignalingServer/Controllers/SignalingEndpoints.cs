using Microsoft.Extensions.Options;
using RemoteDesk.Shared.Constants;
using RemoteDesk.SignalingServer.Connections;
using RemoteDesk.SignalingServer.Security;
using RemoteDesk.SignalingServer.Services;

namespace RemoteDesk.SignalingServer.Controllers;

public static class SignalingEndpoints
{
    public static void MapSignalingEndpoints(this WebApplication app)
    {
        app.MapGet("/health", (PeerRegistry registry) => Results.Ok(new
        {
            status = "ok",
            protocol = ProtocolConstants.ProtocolVersion,
            hosts = registry.HostCount,
            sessions = registry.SessionCount,
        }));

        app.Map(ProtocolConstants.WebSocketPath, async (HttpContext context, SignalingConnectionHandler handler,
            SlidingWindowLimiter limiter, IOptions<SignalingOptions> options) =>
        {
            if (!context.WebSockets.IsWebSocketRequest)
            {
                context.Response.StatusCode = StatusCodes.Status400BadRequest;
                return;
            }
            var ip = context.Connection.RemoteIpAddress?.ToString() ?? "unknown";
            if (!limiter.TryAcquire("ws:" + ip, options.Value.MaxConnectionsPerIpPerMinute))
            {
                context.Response.StatusCode = StatusCodes.Status429TooManyRequests;
                return;
            }
            using var socket = await context.WebSockets.AcceptWebSocketAsync();
            await handler.RunAsync(socket, ip, context.RequestAborted);
        });
    }
}
