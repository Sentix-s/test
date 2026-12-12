using System;
using System.Runtime.InteropServices;
using Microsoft.Extensions.Logging;
using RemoteDesk.Host.Core.ScreenCapture;
using RemoteDesk.Shared.Models;
using Vortice.Direct3D;
using Vortice.Direct3D11;
using Vortice.DXGI;
using Windows.Graphics;
using Windows.Graphics.Capture;
using Windows.Graphics.DirectX;
using Windows.Graphics.DirectX.Direct3D11;
using WinRT;
using static RemoteDesk.Host.Windows.Interop.NativeMethods;

namespace RemoteDesk.Host.Windows.ScreenCapture;

/// <summary>
/// Captures one monitor with Windows.Graphics.Capture (Windows 10 2004+ / Windows 11).
/// WGC delivers a GPU texture only when the screen content changes; the frame is copied into a
/// CPU-readable staging texture and handed to the encoder pipeline as BGRA.
/// Protected content (DRM video, some password fields) appears black by design.
/// </summary>
public sealed class WgcCaptureSource(ILogger<WgcCaptureSource> log) : IScreenCaptureSource
{
    private const DirectXPixelFormat PixelFormat = DirectXPixelFormat.B8G8R8A8UIntNormalized;

    private readonly object _lock = new();
    private ID3D11Device? _device;
    private ID3D11DeviceContext? _context;
    private IDirect3DDevice? _winrtDevice;
    private GraphicsCaptureItem? _item;
    private Direct3D11CaptureFramePool? _pool;
    private GraphicsCaptureSession? _session;
    private ID3D11Texture2D? _staging;
    private SizeInt32 _poolSize;
    private readonly System.Diagnostics.Stopwatch _clock = System.Diagnostics.Stopwatch.StartNew();

    public string Name => "Windows Graphics Capture";
    public bool IsRunning => _session is not null;

    public event Action<FrameView>? FrameArrived;
    public event Action<string>? Failed;

    public static bool IsSupported => GraphicsCaptureSession.IsSupported();

    public void Start(MonitorInfo monitor, bool captureCursor)
    {
        lock (_lock)
        {
            StopLocked();
            if (!GraphicsCaptureSession.IsSupported())
                throw new PlatformNotSupportedException("Windows Graphics Capture is not supported on this system (Windows 10 2004 or newer required).");

            var hmon = WindowsMonitorProvider.FindHandle(monitor);
            if (hmon == IntPtr.Zero) throw new InvalidOperationException($"Monitor {monitor.Name} is no longer connected.");

            CreateDevice();
            _item = CreateItemForMonitor(hmon);
            _item.Closed += (_, _) => Failed?.Invoke("The captured display was disconnected.");
            _poolSize = _item.Size;
            _pool = Direct3D11CaptureFramePool.CreateFreeThreaded(_winrtDevice!, PixelFormat, 2, _poolSize);
            _pool.FrameArrived += OnFrameArrived;
            _session = _pool.CreateCaptureSession(_item);
            _session.IsCursorCaptureEnabled = captureCursor;
            TryDisableBorder(_session);
            _session.StartCapture();
            log.LogInformation("Capturing {Monitor} {W}x{H}", monitor.Name, _poolSize.Width, _poolSize.Height);
        }
    }

    public void Stop()
    {
        lock (_lock) StopLocked();
    }

    public void Dispose()
    {
        lock (_lock)
        {
            StopLocked();
            _staging?.Dispose();
            _staging = null;
            _context?.Dispose();
            _context = null;
            _device?.Dispose();
            _device = null;
            (_winrtDevice as IDisposable)?.Dispose();
            _winrtDevice = null;
        }
    }

    private void StopLocked()
    {
        if (_pool is not null) _pool.FrameArrived -= OnFrameArrived;
        _session?.Dispose();
        _pool?.Dispose();
        _session = null;
        _pool = null;
        _item = null;
    }

    private void OnFrameArrived(Direct3D11CaptureFramePool sender, object args)
    {
        lock (_lock)
        {
            if (_pool is null || !ReferenceEquals(sender, _pool)) return;
            using var frame = sender.TryGetNextFrame();
            if (frame is null) return;

            var contentSize = frame.ContentSize;
            if (contentSize.Width != _poolSize.Width || contentSize.Height != _poolSize.Height)
            {
                // Resolution / orientation changed: resize the pool; the next frame has the new size.
                _poolSize = contentSize;
                _pool.Recreate(_winrtDevice!, PixelFormat, 2, contentSize);
                return;
            }

            try
            {
                using var texture = GetTexture(frame.Surface);
                var desc = texture.Description;
                var width = Math.Min((int)desc.Width, contentSize.Width) & ~1;
                var height = Math.Min((int)desc.Height, contentSize.Height) & ~1;
                if (width <= 0 || height <= 0) return;
                EnsureStaging(width, height);
                _context!.CopySubresourceRegion(_staging!, 0, 0, 0, 0, texture, 0, new Vortice.Mathematics.Box(0, 0, 0, width, height, 1));
                var mapped = _context.Map(_staging!, 0, MapMode.Read, Vortice.Direct3D11.MapFlags.None);
                try
                {
                    FrameArrived?.Invoke(new FrameView
                    {
                        Data = mapped.DataPointer,
                        Width = width,
                        Height = height,
                        Stride = (int)mapped.RowPitch,
                        Timestamp = _clock.Elapsed,
                    });
                }
                finally
                {
                    _context.Unmap(_staging!, 0);
                }
            }
            catch (Exception ex)
            {
                log.LogWarning(ex, "Frame copy failed");
                Failed?.Invoke(ex.Message);
            }
        }
    }

    private void EnsureStaging(int width, int height)
    {
        if (_staging is not null && _staging.Description.Width == (uint)width && _staging.Description.Height == (uint)height) return;
        _staging?.Dispose();
        _staging = _device!.CreateTexture2D(new Texture2DDescription
        {
            Width = (uint)width,
            Height = (uint)height,
            MipLevels = 1,
            ArraySize = 1,
            Format = Format.B8G8R8A8_UNorm,
            SampleDescription = new SampleDescription(1, 0),
            Usage = ResourceUsage.Staging,
            BindFlags = BindFlags.None,
            CPUAccessFlags = CpuAccessFlags.Read,
            MiscFlags = ResourceOptionFlags.None,
        });
    }

    private void CreateDevice()
    {
        if (_device is not null) return;
        D3D11.D3D11CreateDevice(null, DriverType.Hardware, DeviceCreationFlags.BgraSupport,
            [FeatureLevel.Level_11_1, FeatureLevel.Level_11_0, FeatureLevel.Level_10_1], out _device!, out _context!).CheckError();
        using var dxgiDevice = _device.QueryInterface<IDXGIDevice>();
        Marshal.ThrowExceptionForHR(CreateDirect3D11DeviceFromDXGIDevice(dxgiDevice.NativePointer, out var inspectable));
        try
        {
            _winrtDevice = MarshalInterface<IDirect3DDevice>.FromAbi(inspectable);
        }
        finally
        {
            Marshal.Release(inspectable);
        }
    }

    private static GraphicsCaptureItem CreateItemForMonitor(IntPtr hmon)
    {
        var factory = ActivationFactory.Get("Windows.Graphics.Capture.GraphicsCaptureItem");
        var interop = factory.AsInterface<IGraphicsCaptureItemInterop>();
        var iid = IID_IGraphicsCaptureItem;
        var itemPtr = interop.CreateForMonitor(hmon, ref iid);
        try
        {
            return GraphicsCaptureItem.FromAbi(itemPtr);
        }
        finally
        {
            Marshal.Release(itemPtr);
        }
    }

    private static ID3D11Texture2D GetTexture(IDirect3DSurface surface)
    {
        var access = ((IWinRTObject)surface).NativeObject.AsInterface<Interop.NativeMethods.IDirect3DDxgiInterfaceAccess>();
        var iid = IID_ID3D11Texture2D;
        return new ID3D11Texture2D(access.GetInterface(ref iid));
    }

    private void TryDisableBorder(GraphicsCaptureSession session)
    {
        // Windows 11 lets desktop apps hide the yellow capture border. RemoteDesk shows its own,
        // clearly labelled "remote control active" bar instead. On older builds the border stays.
        try
        {
            session.IsBorderRequired = false;
        }
        catch (Exception ex)
        {
            log.LogDebug("Capture border cannot be hidden on this Windows build: {Error}", ex.Message);
        }
    }
}
