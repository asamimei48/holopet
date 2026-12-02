//! Native startup splash.
//!
//! A WebView-based splash still waits for the WebView2 runtime, which is the very
//! thing that makes the first seconds feel empty. This is a plain layered Win32
//! window (no WebView, no compositing at runtime): it blits pre-rendered spinner
//! frames, so it appears milliseconds after the process starts. The main window
//! calls `finish()` when the first model frame is ready, and the thread tears the
//! window down itself. A timeout guarantees it never outlives a failed start.

#[cfg(windows)]
mod platform {
    use std::sync::atomic::{AtomicBool, Ordering};
    use std::time::{Duration, Instant};

    use windows_sys::Win32::Foundation::{HWND, POINT, RECT, SIZE};
    use windows_sys::Win32::Graphics::Gdi::{
        CreateCompatibleDC, CreateDIBSection, DeleteDC, DeleteObject, GetDC, GetDeviceCaps,
        ReleaseDC, SelectObject, AC_SRC_ALPHA, AC_SRC_OVER, BITMAPINFO, BITMAPINFOHEADER, BI_RGB,
        BLENDFUNCTION, DIB_RGB_COLORS, LOGPIXELSY, RGBQUAD,
    };
    use windows_sys::Win32::System::LibraryLoader::GetModuleHandleW;
    use windows_sys::Win32::UI::WindowsAndMessaging::{
        CreateWindowExW, DefWindowProcW, DestroyWindow, DispatchMessageW, PeekMessageW,
        SetWindowPos, HWND_TOPMOST, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE,
        RegisterClassW, ShowWindow, SystemParametersInfoW, TranslateMessage, UpdateLayeredWindow,
        MSG, PM_REMOVE, SPI_GETWORKAREA, SW_SHOWNOACTIVATE, ULW_ALPHA, WNDCLASSW,
        WS_EX_LAYERED, WS_EX_NOACTIVATE, WS_EX_TOOLWINDOW, WS_EX_TOPMOST, WS_EX_TRANSPARENT,
        WS_POPUP,
    };

    const FRAMES: usize = 30;
    const FRAME_MS: u64 = 33; // 1 s per revolution
    const BOX: i32 = 120; // logical size of the spinner
    const TIMEOUT: Duration = Duration::from_secs(20);

    static STOP: AtomicBool = AtomicBool::new(false);

    pub fn start() {
        STOP.store(false, Ordering::SeqCst);
        std::thread::spawn(|| {
            // A splash failure must never prevent the application from starting.
            let _ = std::panic::catch_unwind(run);
        });
    }

    pub fn finish() {
        STOP.store(true, Ordering::SeqCst);
    }

    unsafe extern "system" fn wndproc(hwnd: HWND, message: u32, wparam: usize, lparam: isize) -> isize {
        DefWindowProcW(hwnd, message, wparam, lparam)
    }

    fn scale_for_dpi(dpi: i32) -> f64 {
        if dpi >= 240 {
            3.0
        } else if dpi >= 168 {
            2.0
        } else if dpi >= 132 {
            1.5
        } else {
            1.0
        }
    }

    fn run() {
        let screen = unsafe { GetDC(std::ptr::null_mut()) };
        if screen.is_null() {
            return;
        }
        let dpi = unsafe { GetDeviceCaps(screen, LOGPIXELSY as i32) };
        let scale = scale_for_dpi(if dpi > 0 { dpi } else { 96 });
        let bytes: &[u8] = match scale {
            3.0 => include_bytes!("../assets/splash-frames-3x.png"),
            2.0 => include_bytes!("../assets/splash-frames-2x.png"),
            1.5 => include_bytes!("../assets/splash-frames-1.5x.png"),
            _ => include_bytes!("../assets/splash-frames-1x.png"),
        };
        let Ok(image) = tauri::image::Image::from_bytes(bytes) else {
            unsafe { ReleaseDC(std::ptr::null_mut(), screen) };
            return;
        };
        let frame_size = (BOX as f64 * scale).round() as u32;
        let rgba = image.rgba().to_vec();
        let frame_len = (frame_size * frame_size * 4) as usize;
        if rgba.len() < frame_len * FRAMES {
            unsafe { ReleaseDC(std::ptr::null_mut(), screen) };
            return;
        }

        let instance = unsafe { GetModuleHandleW(std::ptr::null()) };
        let class_name: Vec<u16> = "HoloPetSplash\0".encode_utf16().collect();
        let class = WNDCLASSW {
            style: 0,
            lpfnWndProc: Some(wndproc),
            cbClsExtra: 0,
            cbWndExtra: 0,
            hInstance: instance,
            hIcon: std::ptr::null_mut(),
            hCursor: std::ptr::null_mut(),
            hbrBackground: std::ptr::null_mut(),
            lpszMenuName: std::ptr::null(),
            lpszClassName: class_name.as_ptr(),
        };
        unsafe { RegisterClassW(&class) };

        let mut work = RECT { left: 0, top: 0, right: 0, bottom: 0 };
        unsafe {
            SystemParametersInfoW(SPI_GETWORKAREA, 0, &mut work as *mut RECT as *mut _, 0);
        }
        let width = work.right - work.left;
        let height = work.bottom - work.top;
        let x = work.left + (width - frame_size as i32) / 2;
        let y = work.top + (height - frame_size as i32) / 2;

        let ex_style = WS_EX_LAYERED | WS_EX_TOPMOST | WS_EX_TOOLWINDOW | WS_EX_NOACTIVATE | WS_EX_TRANSPARENT;
        let hwnd = unsafe {
            CreateWindowExW(ex_style, class_name.as_ptr(), class_name.as_ptr(), WS_POPUP,
                x, y, frame_size as i32, frame_size as i32,
                std::ptr::null_mut(), std::ptr::null_mut(), instance, std::ptr::null_mut())
        };
        if hwnd.is_null() {
            unsafe { ReleaseDC(std::ptr::null_mut(), screen) };
            return;
        }

        let memory = unsafe { CreateCompatibleDC(screen) };
        let header = BITMAPINFOHEADER {
            biSize: std::mem::size_of::<BITMAPINFOHEADER>() as u32,
            biWidth: frame_size as i32,
            biHeight: -(frame_size as i32),
            biPlanes: 1,
            biBitCount: 32,
            biCompression: BI_RGB,
            biSizeImage: 0,
            biXPelsPerMeter: 0,
            biYPelsPerMeter: 0,
            biClrUsed: 0,
            biClrImportant: 0,
        };
        let mut info = BITMAPINFO {
            bmiHeader: header,
            bmiColors: [RGBQUAD { rgbBlue: 0, rgbGreen: 0, rgbRed: 0, rgbReserved: 0 }],
        };
        let mut bits: *mut std::ffi::c_void = std::ptr::null_mut();
        let bitmap = unsafe { CreateDIBSection(memory, &mut info, DIB_RGB_COLORS, &mut bits, std::ptr::null_mut(), 0) };
        if bitmap.is_null() || bits.is_null() {
            unsafe {
                DeleteDC(memory);
                DestroyWindow(hwnd);
                ReleaseDC(std::ptr::null_mut(), screen);
            }
            return;
        }
        unsafe { SelectObject(memory, bitmap) };

        let blend = BLENDFUNCTION {
            BlendOp: AC_SRC_OVER as u8,
            BlendFlags: 0,
            SourceConstantAlpha: 255,
            AlphaFormat: AC_SRC_ALPHA as u8,
        };
        let destination = POINT { x, y };
        let size = SIZE { cx: frame_size as i32, cy: frame_size as i32 };
        let origin = POINT { x: 0, y: 0 };

        let started = Instant::now();
        let mut shown = false;
        loop {
            if STOP.load(Ordering::Acquire) || started.elapsed() > TIMEOUT {
                break;
            }
            let frame = ((started.elapsed().as_millis() as u64 / FRAME_MS) % FRAMES as u64) as usize;
            let source = &rgba[frame * frame_len..(frame + 1) * frame_len];
            // Windows layered windows expect BGRA, the decoded PNG is RGBA.
            let target = unsafe { std::slice::from_raw_parts_mut(bits as *mut u8, frame_len) };
            for (rgba_pixel, bgra_pixel) in source.chunks_exact(4).zip(target.chunks_exact_mut(4)) {
                // UpdateLayeredWindow with AC_SRC_ALPHA expects premultiplied
                // colours; straight RGBA makes every soft edge turn black.
                let alpha = rgba_pixel[3] as u32;
                let scale = |channel: u8| ((channel as u32 * alpha + 127) / 255) as u8;
                bgra_pixel[0] = scale(rgba_pixel[2]);
                bgra_pixel[1] = scale(rgba_pixel[1]);
                bgra_pixel[2] = scale(rgba_pixel[0]);
                bgra_pixel[3] = rgba_pixel[3];
            }
            unsafe {
                UpdateLayeredWindow(hwnd, screen, &destination, &size, memory, &origin, 0, &blend, ULW_ALPHA);
                if !shown {
                    ShowWindow(hwnd, SW_SHOWNOACTIVATE);
                    shown = true;
                }
            }
            // The pet window is topmost as well and is created after this one, so
            // re-raise the splash periodically to stay in front while loading.
            if frame % 15 == 0 {
                unsafe {
                    SetWindowPos(hwnd, HWND_TOPMOST, 0, 0, 0, 0,
                        SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE);
                }
            }
            let mut message: MSG = unsafe { std::mem::zeroed() };
            while unsafe { PeekMessageW(&mut message, std::ptr::null_mut(), 0, 0, PM_REMOVE) } != 0 {
                unsafe {
                    TranslateMessage(&message);
                    DispatchMessageW(&message);
                }
            }
            std::thread::sleep(Duration::from_millis(16));
        }

        unsafe {
            DestroyWindow(hwnd);
            SelectObject(memory, std::ptr::null_mut());
            DeleteObject(bitmap);
            DeleteDC(memory);
            ReleaseDC(std::ptr::null_mut(), screen);
        }
    }
}

#[cfg(windows)]
pub use platform::{finish, start};

#[cfg(not(windows))]
pub fn start() {}

#[cfg(not(windows))]
pub fn finish() {}
