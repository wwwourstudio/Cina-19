use serde::{Deserialize, Serialize};
use wasm_bindgen::prelude::*;

/// Canonical Cina ETH/USD conversion rate shared across PayDrawer, Auctions, and Wallet.
pub const CINA_ETH_USD_RATE: f64 = 3200.0;

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RoleCredit {
    #[serde(rename = "filmId")]
    pub film_id: Option<String>,
    #[serde(rename = "as")]
    pub character_as: Option<String>,
    pub lead: Option<bool>,
    pub episodes: Option<u32>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WaterfallSplitResult {
    pub total_cents: i64,
    pub creator_cents: i64,
    pub investors_cents: i64,
    pub cast_cents: i64,
    pub platform_cents: i64,
}

#[wasm_bindgen]
pub fn usd_to_eth_x10000(usd_cents: i64) -> i64 {
    if usd_cents <= 0 {
        return 0;
    }
    let usd = (usd_cents as f64) / 100.0;
    let eth = usd / CINA_ETH_USD_RATE;
    (eth * 10000.0).round() as i64
}

#[wasm_bindgen]
pub fn eth_x10000_to_usd_cents(eth_x10000: i64) -> i64 {
    if eth_x10000 <= 0 {
        return 0;
    }
    let eth = (eth_x10000 as f64) / 10000.0;
    (eth * CINA_ETH_USD_RATE * 100.0).round() as i64
}

/// Deterministic integer-cent split calculation matching CinaSplitRouter.sol basis points.
#[wasm_bindgen]
pub fn compute_waterfall_splits_js(
    total_cents: i64,
    creator_bps: u32,
    investors_bps: u32,
    cast_bps: u32,
    platform_bps: u32,
) -> JsValue {
    let split = compute_waterfall_splits(
        total_cents,
        creator_bps,
        investors_bps,
        cast_bps,
        platform_bps,
    );
    serde_wasm_bindgen::to_value(&split).unwrap_or(JsValue::NULL)
}

pub fn compute_waterfall_splits(
    total_cents: i64,
    creator_bps: u32,
    investors_bps: u32,
    cast_bps: u32,
    platform_bps: u32,
) -> WaterfallSplitResult {
    let sum_bps = (creator_bps + investors_bps + cast_bps + platform_bps).max(1) as i128;
    let total = total_cents.max(0) as i128;

    let creator = (total * (creator_bps as i128)) / sum_bps;
    let investors = (total * (investors_bps as i128)) / sum_bps;
    let cast = (total * (cast_bps as i128)) / sum_bps;
    let allocated = creator + investors + cast;
    let platform = total - allocated;

    WaterfallSplitResult {
        total_cents: total as i64,
        creator_cents: creator as i64,
        investors_cents: investors as i64,
        cast_cents: cast as i64,
        platform_cents: platform as i64,
    }
}

/// Normalizes heterogeneous role JSON (`string` or `{filmId, as, lead, episodes}`) into display text.
#[wasm_bindgen]
pub fn normalize_role_label(role_json: &str, fallback_archetype: &str) -> String {
    let trimmed = role_json.trim();
    if trimmed.is_empty() || trimmed == "null" || trimmed == "undefined" {
        return if fallback_archetype.trim().is_empty() {
            "Featured Performer".to_string()
        } else {
            fallback_archetype.trim().to_string()
        };
    }

    if !trimmed.starts_with('{') {
        return trimmed.trim_matches('"').to_string();
    }

    if let Ok(parsed) = serde_json::from_str::<RoleCredit>(trimmed) {
        if let Some(character) = parsed.character_as {
            let clean = character.trim();
            if !clean.is_empty() {
                return clean.to_string();
            }
        }
        if !fallback_archetype.trim().is_empty() {
            return fallback_archetype.trim().to_string();
        }
        return if parsed.lead.unwrap_or(false) {
            "Lead Performer".to_string()
        } else {
            "Featured Performer".to_string()
        };
    }

    "Featured Performer".to_string()
}

/// Snaps a timeline playhead or clip edge (in ms) to the nearest anchor within `threshold_ms`.
#[wasm_bindgen]
pub fn snap_timeline_ms(raw_ms: i32, anchors: &[i32], threshold_ms: i32) -> i32 {
    let mut best = raw_ms.max(0);
    let mut best_dist = threshold_ms + 1;
    for &anchor in anchors {
        let dist = (raw_ms - anchor).abs();
        if dist <= threshold_ms && dist < best_dist {
            best = anchor.max(0);
            best_dist = dist;
        }
    }
    best
}

/// Performs corner-sampled chroma & luminance alpha-matting in-place on an RGBA pixel buffer.
#[wasm_bindgen]
pub fn remove_bg_chroma_luma_rgba(rgba: &mut [u8], width: u32, height: u32, tolerance: f32) {
    let w = width as usize;
    let h = height as usize;
    if w == 0 || h == 0 || rgba.len() < w * h * 4 {
        return;
    }

    // Average 4 corner pixels as background matte reference.
    let corners = [
        0usize,
        (w - 1) * 4,
        ((h - 1) * w) * 4,
        ((h - 1) * w + (w - 1)) * 4,
    ];
    let mut bg_r = 0.0f32;
    let mut bg_g = 0.0f32;
    let mut bg_b = 0.0f32;
    for &idx in &corners {
        bg_r += rgba[idx] as f32;
        bg_g += rgba[idx + 1] as f32;
        bg_b += rgba[idx + 2] as f32;
    }
    bg_r /= 4.0;
    bg_g /= 4.0;
    bg_b /= 4.0;

    let inner_tol = tolerance.max(8.0);
    let feather = inner_tol * 1.45;

    for px in rgba.chunks_exact_mut(4) {
        let dr = (px[0] as f32) - bg_r;
        let dg = (px[1] as f32) - bg_g;
        let db = (px[2] as f32) - bg_b;
        let dist = (dr * dr + dg * dg + db * db).sqrt();
        if dist <= inner_tol {
            px[3] = 0;
        } else if dist < feather {
            let alpha_ratio = (dist - inner_tol) / (feather - inner_tol);
            let next_a = ((px[3] as f32) * alpha_ratio).round().clamp(0.0, 255.0) as u8;
            px[3] = next_a;
        }
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn converts_usd_to_eth_deterministically() {
        assert_eq!(usd_to_eth_x10000(320000), 10000); // $3,200.00 -> 1.0000 ETH
        assert_eq!(usd_to_eth_x10000(25000), 781); // $250.00 -> 0.0781 ETH
    }

    #[test]
    fn normalizes_role_objects_safely() {
        let json = r#"{"filmId":"ll","as":"August Rein","lead":true,"episodes":8}"#;
        assert_eq!(normalize_role_label(json, "Noir Lead"), "August Rein");
        assert_eq!(normalize_role_label(r#"{"lead":true}"#, ""), "Lead Performer");
    }

    #[test]
    fn splits_reconcile_to_exact_total() {
        let r = compute_waterfall_splits(10001, 5500, 2500, 1200, 800);
        assert_eq!(
            r.creator_cents + r.investors_cents + r.cast_cents + r.platform_cents,
            10001
        );
    }
}
