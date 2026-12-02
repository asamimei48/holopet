use tauri::{AppHandle, Manager, PhysicalPosition};

// A CSS z-index cannot cross WebViews. Keep the dedicated button window at the
// front of the native topmost band without stealing keyboard focus.
pub fn raise(app: &AppHandle) {
    let Some(window) = app.get_webview_window("floating") else { return; };
    if !window.is_visible().unwrap_or(false) { return; }
    #[cfg(windows)]
    if let Ok(hwnd) = window.hwnd() {
        use windows_sys::Win32::UI::WindowsAndMessaging::{SetWindowPos, HWND_TOPMOST,
            SWP_NOMOVE, SWP_NOSIZE, SWP_NOACTIVATE, SWP_NOOWNERZORDER};
        unsafe {
            SetWindowPos(hwnd.0 as _, HWND_TOPMOST, 0, 0, 0, 0,
                SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE | SWP_NOOWNERZORDER);
        }
    }
    #[cfg(not(windows))]
    let _ = window.set_always_on_top(true);
}

#[tauri::command]
pub fn show_floating_controls(app: AppHandle) -> Result<(), String> {
    let window = app.get_webview_window("floating").ok_or("悬浮按钮窗口不存在")?;
    if !window.is_visible().map_err(|e| e.to_string())? {
        let main = app.get_webview_window("main").ok_or("人物窗口不存在")?;
        // Anchor to the monitor work area, never the potentially off-screen
        // model rectangle at 400% zoom. Ignore old floating-window positions.
        let monitor = main.current_monitor().map_err(|e| e.to_string())?
            .or(window.primary_monitor().map_err(|e| e.to_string())?)
            .ok_or("无法取得屏幕工作区域")?;
        let area = monitor.work_area();
        let size = window.outer_size().map_err(|e| e.to_string())?;
        let ratio = monitor.scale_factor();
        let dpi_change = ratio / window.scale_factor().map_err(|e| e.to_string())?;
        let width = (size.width as f64 * dpi_change).round() as i32;
        let height = (size.height as f64 * dpi_change).round() as i32;
        let margin = (16.0 * ratio).round() as i32;
        window.set_position(PhysicalPosition::new(
            (area.position.x + area.size.width as i32 - width - margin).max(area.position.x),
            (area.position.y + area.size.height as i32 - height - margin).max(area.position.y),
        ))
            .map_err(|e| e.to_string())?;
    }
    window.show().map_err(|e| e.to_string())?;
    raise(&app);
    if let Some(controls) = app.get_webview_window("controls") {
        use tauri::Emitter;
        app.emit_to("floating", "pet-control-visibility", controls.is_visible().unwrap_or(false))
            .map_err(|e| e.to_string())?;
    }
    Ok(())
}
