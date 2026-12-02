#[derive(Clone, Copy)]
pub struct Rect {
    pub x: i32,
    pub y: i32,
    pub width: u32,
    pub height: u32,
}

fn overlap(a: Rect, b: Rect) -> i64 {
    let w = ((a.x as i64 + a.width as i64).min(b.x as i64 + b.width as i64)
        - (a.x as i64).max(b.x as i64)).max(0);
    let h = ((a.y as i64 + a.height as i64).min(b.y as i64 + b.height as i64)
        - (a.y as i64).max(b.y as i64)).max(0);
    w * h
}

pub fn restore(saved: Rect, current: (u32, u32), areas: &[Rect], is_model: bool) -> (i32, i32) {
    // Compare the SAVED full-size rectangle to monitors. The startup window
    // is temporarily smaller; its top-left/centre can legitimately be offscreen.
    let visible = areas.iter().any(|area| overlap(saved, *area) > 0);
    let (x, y) = if is_model {
        (saved.x + (saved.width as i64 - current.0 as i64) as i32 / 2,
         saved.y + (saved.height as i64 - current.1 as i64) as i32 / 2)
    } else { (saved.x, saved.y) };
    if is_model && visible { return (x, y); }
    let Some(area) = areas.iter().max_by_key(|area| overlap(saved, **area)) else { return (x, y); };
    // A disconnected monitor must not leave every part of the pet unreachable.
    (x.clamp(area.x, (area.x as i64 + area.width as i64 - current.0 as i64).max(area.x as i64) as i32),
     y.clamp(area.y, (area.y as i64 + area.height as i64 - current.1 as i64).max(area.y as i64) as i32))
}

#[cfg(test)]
mod tests {
    use super::*;
    const SCREEN: Rect = Rect { x: 0, y: 0, width: 1920, height: 1040 };

    #[test]
    fn large_pet_keeps_user_height_after_startup_resize() {
        for y in [-2000, -1100, -100, 800] {
            let saved = Rect { x: -400, y, width: 2048, height: 3048 };
            let startup = (500, 750);
            let p = restore(saved, startup, &[SCREEN], true);
            // Same centre-preserving resize as resize_pet_window.
            assert_eq!((p.0 + (startup.0 as i32 - saved.width as i32)/2,
                        p.1 + (startup.1 as i32 - saved.height as i32)/2), (saved.x, saved.y));
        }
    }

    #[test]
    fn negative_monitor_coordinates_and_partial_visibility_are_valid() {
        let left = Rect { x: -1920, ..SCREEN };
        let saved = Rect { x: -2300, y: -500, width: 2048, height: 3048 };
        assert_eq!(restore(saved, (2048,3048), &[left,SCREEN], true), (-2300,-500));
    }

    #[test]
    fn fully_disconnected_pet_is_recovered_but_controls_stay_onscreen() {
        let saved = Rect { x: 4000, y: -2000, width: 2048, height: 3048 };
        let p = restore(saved, (500,750), &[SCREEN], true);
        assert!(p.0 >= 0 && p.0 <= 1420 && p.1 >= 0 && p.1 <= 290);
        assert_eq!(restore(Rect { x: 1800, y: -100, width: 600, height: 740 }, (600,740), &[SCREEN], false), (1320,0));
    }
}
