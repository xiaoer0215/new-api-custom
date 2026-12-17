export const drawingPageStyles = `
.drawing-page-shell {
  width: 100%;
  height: 100%;
  min-height: 0;
  overflow-y: auto;
  overflow-x: hidden;
  padding: var(--workspace-gutter);
  container: drawing / inline-size;
  margin: 0;
  max-width: none;
  box-sizing: border-box;
  background: var(--background);
}
.drawing-page-header {
  display: flex;
  justify-content: space-between;
  align-items: center;
  gap: 12px;
  margin-bottom: 16px;
}
.drawing-page-title {
  display: flex; align-items: center; gap: 8px; min-width: 0;
  font-size: var(--page-title-size); line-height: 1.4; letter-spacing: -0.025em; font-weight: 600;
}
.drawing-stage-grid {
  display: grid; grid-template-columns: minmax(400px, 0.9fr) minmax(520px, 1fr);
  gap: 16px; align-items: start;
}
.drawing-panel-card {
  border: 1px solid color-mix(in oklab, var(--border) 92%, transparent) !important;
  border-radius: var(--ui-radius) !important; box-shadow: none !important;
  background: var(--card) !important;
  overflow: hidden;
}
.drawing-panel-body { padding: 16px !important; }
.drawing-form-stack { display: flex; flex-direction: column; gap: 12px; }
.drawing-config-pills { display: flex; flex-wrap: wrap; gap: 6px; }
.drawing-field-block { display: flex; flex-direction: column; gap: 7px; }
.drawing-field-head {
  display: flex; justify-content: space-between; align-items: center;
  gap: 12px; flex-wrap: wrap;
}
.drawing-upload-panel {
  border: 1px dashed color-mix(in oklab, var(--primary) 30%, var(--border) 70%);
  border-radius: var(--ui-radius); padding: 12px;
  background: color-mix(in oklab, var(--primary) 3%, var(--card) 97%);
  transition: border-color 0.18s ease, background 0.18s ease;
}
.drawing-upload-panel:hover {
  border-color: color-mix(in oklab, var(--primary) 55%, var(--border) 45%);
}
.drawing-upload-panel.is-muted { opacity: 0.75; }
.drawing-upload-placeholder {
  min-height: 120px; display: flex; flex-direction: column; align-items: center;
  justify-content: center; gap: 8px; text-align: center;
}
.drawing-upload-icon {
  width: 34px; height: 34px; border-radius: var(--ui-radius); display: inline-flex;
  align-items: center; justify-content: center;
  background: color-mix(in oklab, var(--primary) 18%, var(--card) 82%); color: var(--primary);
}
.drawing-reference-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
.drawing-reference-item, .drawing-reference-add {
  position: relative; border-radius: var(--ui-radius); overflow: hidden;
  border: 1px solid color-mix(in oklab, var(--border) 92%, transparent);
  background: var(--card); min-height: 112px;
}
.drawing-reference-add {
  display: flex; flex-direction: column; align-items: center; justify-content: center;
  gap: 10px; color: var(--muted-foreground);
}
.drawing-reference-image {
  width: 100%; aspect-ratio: 1 / 1; object-fit: cover; display: block;
}
.drawing-reference-remove {
  position: absolute; top: 8px; right: 8px; width: 30px; height: 30px;
  border-radius: var(--ui-radius); border: 0; display: inline-flex; align-items: center;
  justify-content: center; color: white; background: rgba(15, 23, 42, 0.72);
}
.drawing-reference-meta { display: flex; flex-direction: column; gap: 2px; padding: 7px; font-size: 11px; }
.drawing-reference-meta span:first-child {
  color: var(--foreground); font-weight: 600; white-space: nowrap;
  overflow: hidden; text-overflow: ellipsis;
}
.drawing-reference-meta span:last-child { color: var(--muted-foreground); }
.drawing-setup-shell { display: flex; flex-direction: column; gap: 10px; }
.drawing-token-panel {
  padding: 10px 12px; border-radius: var(--ui-radius);
  border: 1px solid color-mix(in oklab, var(--border) 92%, transparent);
  background: color-mix(in oklab, var(--primary) 3%, var(--card) 97%);
}
.drawing-panel-kicker { font-size: 12px; font-weight: 600; color: var(--primary); margin-bottom: 6px; }
.drawing-token-header {
  display: flex; align-items: center; justify-content: space-between; gap: 10px;
  font-size: 13px; font-weight: 600; color: var(--foreground);
}
.drawing-token-header span { color: var(--primary); white-space: nowrap; }
.drawing-token-header strong {
  min-width: 0; overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
  border: 1px solid color-mix(in oklab, var(--border) 82%, transparent);
  border-radius: 999px; background: color-mix(in oklab, var(--background) 78%, transparent);
  padding: 5px 10px; font-size: 12px; color: var(--foreground);
}
.drawing-token-title, .drawing-control-title {
  font-size: 15px; font-weight: 600; color: var(--foreground);
}
.drawing-token-note, .drawing-control-note {
  display: block; margin-top: 3px; font-size: 12px; line-height: 1.35; color: var(--muted-foreground);
}
.drawing-control-note { white-space: nowrap; overflow: hidden; text-overflow: ellipsis; }
.drawing-inline-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; }
.drawing-control-card {
  padding: 8px 10px; border-radius: var(--ui-radius);
  border: 1px solid color-mix(in oklab, var(--border) 92%, transparent);
  background: var(--card);
}
.drawing-select-trigger {
  margin-top: 6px; width: 100% !important; height: 34px !important;
  border-radius: var(--ui-radius) !important;
  background: var(--card) !important;
}
.drawing-action-bar { display: flex; align-items: center; gap: 8px; }
.drawing-action-bar--full > button { width: 100%; }
.drawing-generate-button {
  height: 42px !important; border-radius: var(--ui-radius) !important; font-size: 14px !important;
  font-weight: 600; background: var(--primary);
  color: var(--primary-foreground);
}
.drawing-error-box {
  border: 1px solid color-mix(in oklab, var(--destructive) 25%, var(--border) 75%);
  background: color-mix(in oklab, var(--destructive) 5%, var(--card) 95%); color: var(--destructive);
  border-radius: var(--ui-radius); padding: 12px 14px; line-height: 1.7; font-size: 13px;
}
.drawing-preview-head {
  display: flex; justify-content: space-between; align-items: flex-start; gap: 10px; margin-bottom: 10px;
}
.drawing-preview-subtitle {
  display: block; margin-top: 4px; font-size: 12px; line-height: 1.45; color: var(--muted-foreground);
}
.drawing-preview-stage {
  position: relative; min-height: 430px; border-radius: var(--ui-radius); overflow: hidden;
  border: 1px solid color-mix(in oklab, var(--border) 90%, transparent);
  background: color-mix(in srgb, var(--muted) 40%, var(--card));
}
.drawing-preview-empty {
  position: absolute; inset: 0; padding: 18px; display: flex; flex-direction: column;
  align-items: center; justify-content: center; gap: 10px; text-align: center;
  color: var(--muted-foreground);
}
.drawing-preview-timer { display: flex; flex-direction: column; align-items: center; gap: 6px; }
.drawing-preview-timer span { font-size: 13px; color: var(--primary); }
.drawing-preview-timer strong {
  font-size: 18px; line-height: 1; color: var(--foreground);
  letter-spacing: 0.04em; font-variant-numeric: tabular-nums;
}

.drawing-single-preview { position: absolute; inset: 0; padding: 14px; }
.drawing-single-preview-image {
  width: 100%; height: 100%; object-fit: contain; display: block;
  border-radius: var(--ui-radius); background: white;
}
.drawing-single-preview-actions, .drawing-preview-grid-actions {
  position: absolute; top: 22px; right: 22px; display: flex; gap: 6px;
}
.drawing-preview-grid {
  position: absolute; inset: 0; padding: 14px; display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px;
}
.drawing-preview-grid-item {
  position: relative; border-radius: var(--ui-radius); overflow: hidden; background: white;
  border: 1px solid color-mix(in oklab, var(--border) 90%, transparent);
}
.drawing-preview-grid-item img {
  width: 100%; height: 100%; object-fit: contain; display: block; background: white;
}
.drawing-result-details { margin-top: 12px; }
.drawing-preview-stat-row {
  display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: 8px; margin-bottom: 10px;
}
.drawing-preview-stat {
  display: flex; flex-direction: column; gap: 4px; padding: 10px 12px;
  border-radius: var(--ui-radius); border: 1px solid color-mix(in oklab, var(--border) 82%, transparent);
  background: color-mix(in oklab, var(--card) 88%, transparent);
}
.drawing-preview-stat span { font-size: 12px; color: var(--muted-foreground); }
.drawing-preview-stat strong { font-size: 14px; color: var(--foreground); word-break: break-word; }
.drawing-detail-card {
  padding: 12px 14px; border-radius: var(--ui-radius);
  border: 1px solid color-mix(in oklab, var(--border) 82%, transparent);
  background: color-mix(in oklab, var(--card) 92%, transparent);
}
.drawing-detail-title {
  display: block; margin-bottom: 5px; font-size: 13px; font-weight: 600; color: var(--foreground);
}
.drawing-response-text {
  display: block; font-size: 12px; line-height: 1.5; color: var(--muted-foreground); white-space: pre-wrap;
}
.drawing-history-fab {
  position: fixed; right: 60px; bottom: 12px; z-index: 40; height: 36px;
  display: inline-flex; align-items: center; gap: 10px; border: 0; border-radius: var(--ui-radius);
  padding: 0 16px; background: var(--primary); color: var(--primary-foreground);
  box-shadow: 0 2px 6px rgb(15 23 42 / 0.1); font-weight: 600;
}
.drawing-history-fab em {
  min-width: 22px; height: 22px; display: inline-flex; align-items: center;
  justify-content: center; border-radius: var(--ui-radius); background: rgba(255, 255, 255, 0.16);
  font-style: normal; font-size: 12px;
}
.drawing-history-sheet {
  width: min(560px, calc(100vw - 24px)) !important; max-width: 560px !important; padding: 0 !important;
}
.drawing-history-sheet-body {
  flex: 1; min-height: 0; display: flex; flex-direction: column; padding: 0 18px 18px;
}
.drawing-history-drawer-grid {
  flex: 1; min-height: 0; overflow-y: auto; display: grid;
  grid-template-columns: repeat(auto-fill, minmax(148px, 1fr)); align-content: start;
  gap: 12px; padding: 12px 2px 12px;
}
.drawing-history-drawer-card {
  position: relative; overflow: hidden; border-radius: var(--ui-radius);
  border: 1px solid color-mix(in oklab, var(--border) 95%, transparent);
  background: var(--card); outline: none;
  display: flex; flex-direction: column;
}
.drawing-history-drawer-card.is-active {
  border-color: var(--primary); box-shadow: 0 0 0 1px var(--primary);
}
.drawing-history-media {
  position: relative; aspect-ratio: 1 / 1; overflow: hidden;
  background: var(--muted);
}
.drawing-history-drawer-image {
  width: 100%; height: 100%; display: block; object-fit: cover; background: var(--muted);
}
.drawing-history-edit-tip {
  position: absolute; top: 8px; right: 8px; width: 30px; height: 30px;
  display: inline-flex; align-items: center; justify-content: center; border-radius: var(--ui-radius);
  border: 0; background: rgba(15, 23, 42, 0.72); color: #fff; z-index: 2;
}
.drawing-history-card-overlay {
  position: absolute; left: 10px; right: 10px; bottom: 10px;
  display: flex; align-items: center; justify-content: center; flex-wrap: wrap;
  gap: 8px; padding: 0; background: transparent;
  opacity: 0; pointer-events: none; transition: opacity 0.18s ease;
}
.drawing-history-drawer-card:hover .drawing-history-card-overlay,
.drawing-history-drawer-card:focus-within .drawing-history-card-overlay {
  opacity: 1; pointer-events: auto;
}
.drawing-history-card-overlay button {
  min-width: 0; max-width: 100%; display: inline-flex; align-items: center; justify-content: center; gap: 4px; border: 0;
  border-radius: var(--ui-radius); padding: 9px 12px; background: rgba(255, 255, 255, 0.94);
  color: #0f172a; font-size: 12px; line-height: 1; font-weight: 600;
  box-shadow: 0 6px 18px rgba(15, 23, 42, 0.18);
  white-space: nowrap;
}
.drawing-history-card-info {
  padding: 9px 10px 10px; display: flex; flex-direction: column; gap: 4px; flex: 1;
}
.drawing-history-card-info span, .drawing-history-card-info small {
  overflow: hidden; text-overflow: ellipsis; white-space: nowrap;
}
.drawing-history-card-info span { color: var(--foreground); font-size: 13px; font-weight: 600; }
.drawing-history-card-info small { color: var(--muted-foreground); font-size: 11px; font-weight: 650; }
.drawing-history-pagination {
  display: flex; align-items: center; justify-content: center; gap: 8px;
  padding-top: 12px; border-top: 1px solid color-mix(in oklab, var(--border) 92%, transparent);
}
.drawing-history-pagination button {
  min-width: 34px; height: 34px; display: inline-flex; align-items: center;
  justify-content: center; border: 1px solid color-mix(in oklab, var(--border) 96%, transparent);
  border-radius: var(--ui-radius); background: var(--card);
  color: var(--muted-foreground); font-size: 13px; font-weight: 600;
}
.drawing-history-pagination button.is-active {
  border-color: var(--primary); background: var(--primary); color: var(--primary-foreground);
}
.drawing-history-pagination button:disabled { cursor: not-allowed; opacity: 0.45; }
.drawing-preview-dialog {
  width: min(1320px, calc(100vw - 24px)) !important;
  max-width: min(1320px, calc(100vw - 24px)) !important;
  padding: 16px !important;
  gap: 12px !important;
  border-radius: var(--ui-radius) !important;
  background: var(--card) !important;
}

.drawing-preview-dialog-toolbar {
  display: flex;
  align-items: center;
  justify-content: space-between;
  gap: 12px;
  padding-right: 36px;
}
.drawing-preview-dialog-title {
  font-size: 16px;
  font-weight: 600;
  color: var(--foreground);
}
.drawing-preview-dialog-stage {
  display: flex;
  align-items: center;
  justify-content: center;
  min-height: 240px;
  max-height: calc(100dvh - 140px);
  overflow: auto;
  border-radius: var(--ui-radius);
  border: 1px solid color-mix(in oklab, var(--border) 90%, transparent);
  background: var(--muted);
  padding: 14px;
}
.drawing-preview-dialog-image {
  display: block;
  max-width: 100%;
  max-height: calc(100dvh - 180px);
  margin: 0 auto;
  border-radius: var(--ui-radius);
  background: white;
  object-fit: contain;
}
@container drawing (width < 940px) {
  .drawing-stage-grid { grid-template-columns: 1fr; }
  .drawing-inline-grid, .drawing-preview-stat-row { grid-template-columns: repeat(2, minmax(0, 1fr)); }
}
@media (max-width: 768px) {
  .drawing-inline-grid, .drawing-reference-grid, .drawing-preview-stat-row { grid-template-columns: 1fr; }
  .drawing-preview-stage { min-height: 420px; }
  .drawing-single-preview-actions, .drawing-preview-grid-actions { top: 22px; right: 22px; }
  .drawing-history-fab { right: 56px; bottom: 12px; height: 36px; border-radius: var(--ui-radius); padding: 0 13px; }
  .drawing-history-sheet { width: 100vw !important; max-width: 100vw !important; }
  .drawing-history-drawer-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 10px; }
  .drawing-history-card-overlay { left: 8px; right: 8px; bottom: 8px; gap: 6px; }
  .drawing-history-card-overlay button { padding: 8px 10px; font-size: 11px; }
  .drawing-preview-dialog {
    width: calc(100vw - 16px) !important;
    max-width: calc(100vw - 16px) !important;
    padding: 12px !important;
    border-radius: var(--ui-radius) !important;
  }
  .drawing-preview-dialog-toolbar {
    align-items: flex-start;
    padding-right: 28px;
  }
  .drawing-preview-dialog-stage {
    max-height: calc(100dvh - 120px);
    padding: 10px;
  }
  .drawing-preview-dialog-image {
    max-height: calc(100dvh - 160px);
  }
}
`
