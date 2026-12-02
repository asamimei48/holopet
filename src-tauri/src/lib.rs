pub mod commands;
mod combination_bundle;
mod window_memory;
mod window_placement;
mod floating_controls;
mod resource_packs;
mod appearance;
mod splash;

use tauri::{Emitter, Manager};

pub fn run() {
    // Native splash first: it does not touch WebView2, so it paints a few
    // milliseconds after the process starts instead of after the runtime is up.
    splash::start();
    tauri::Builder::default()
        .plugin(tauri_plugin_dialog::init())
        .plugin(tauri_plugin_opener::init())
        .setup(|app| {
            let started = std::time::Instant::now();
            window_memory::initialize(app.handle())?;
            let memory = started.elapsed();
            // Reading the theme validates ~40 files and lists every installed
            // theme pack. Run it beside WebView creation instead of blocking the
            // first window; the frontend call then hits the memoized snapshot.
            let handle = app.handle().clone();
            std::thread::spawn(move || {
                let theme_started = std::time::Instant::now();
                if let Err(error) = appearance::warm(&handle) {
                    eprintln!("加载界面主题失败: {error}");
                }
                eprintln!("startup: window memory {memory:?}, theme warm {:?}", theme_started.elapsed());
            });
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            commands::controls_cursor,
            commands::drag_panel_freely,
            commands::controls_input,
            commands::read_package_file,
            commands::read_runtime_file,
            commands::pick_audio_file,
            commands::read_audio_preview,
            commands::install_custom_bgm,
            commands::set_entry_combination,
            commands::add_custom_combination,
            combination_bundle::export_combination_bundle,
            combination_bundle::import_combination_bundle,
            commands::custom_combination_file_path,
            commands::delete_custom_combination,
            commands::read_touch_combinations,
            commands::write_touch_combinations,
            commands::write_touch_map,
            commands::scan_model_dir,
            commands::find_startup_model,
            commands::remember_model_character,
            commands::list_models,
            appearance::get_theme,
            appearance::set_theme,
            commands::pick_model_folder,
            commands::set_always_on_top,
            commands::set_click_through,
            commands::toggle_controls,
            commands::close_pet,
            commands::open_advanced_editor,
            commands::hide_controls_after_reset,
            commands::close_splash,
            commands::set_dialogue_visible,
            commands::resize_pet_window,
            floating_controls::show_floating_controls,
            window_memory::get_remember_window_position,
            window_memory::set_remember_window_position,
        ])
        .on_window_event(|window, event| {
            if window.label() != "advanced-editor" && matches!(event, tauri::WindowEvent::Focused(_) | tauri::WindowEvent::Moved(_) | tauri::WindowEvent::Resized(_)) {
                floating_controls::raise(window.app_handle());
            }
            if let tauri::WindowEvent::Moved(position) = event {
                window_memory::record(window.app_handle(), window.label(), position, window.outer_size().ok());
            }
            if let tauri::WindowEvent::CloseRequested { api, .. } = event {
                if let Err(err) = window_memory::save(window.app_handle()) {
                    eprintln!("保存窗口位置失败: {err}");
                }
                if window.label() == "controls" {
                    api.prevent_close();
                    let _ = window.emit_to("floating", "pet-control-visibility", false);
                    let _ = window.emit_to("controls", "pet-control-visibility", false);
                } else if window.label() == "dialogue" {
                    api.prevent_close();
                    let _ = window.hide();
                } else if window.label() == "advanced-editor" {
                    api.prevent_close();
                    let _ = window.hide();
                    let _ = window_memory::save(window.app_handle());
                } else if window.label() == "main" {
                    window.app_handle().exit(0);
                } else if window.label() == "floating" {
                    api.prevent_close();
                }
            }
        })
        .run(tauri::generate_context!())
        .expect("error while running tauri application");
}
