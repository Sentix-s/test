namespace RemoteDesk.Host.Core.Security;

/// <summary>
/// Accepts a client message only if its sequence number is strictly greater than the last accepted
/// one. Protects against duplicated or replayed control messages within a session.
/// </summary>
public sealed class SequenceGuard
{
    private long _last;

    public long Last => Interlocked.Read(ref _last);

    public bool Accept(long seq)
    {
        while (true)
        {
            var last = Interlocked.Read(ref _last);
            if (seq <= last) return false;
            if (Interlocked.CompareExchange(ref _last, seq, last) == last) return true;
        }
    }
}
