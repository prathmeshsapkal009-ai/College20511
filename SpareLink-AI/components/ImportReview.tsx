import React, { useMemo, useState } from "react";
import { AlertTriangle, Check, PencilLine } from "lucide-react";

type Row = {
  model?: string;
  name?: string;
  n?: number | string;
  brand?: string;
  price?: number | string;
  confidence?: number;
};

export default function ImportReview({
  rows,
  existingModels,
  bom = false,
  onImport,
}: {
  rows: Row[];
  existingModels: string[];
  bom?: boolean;
  onImport: (rows: Row[]) => void;
}) {
  const [draft, setDraft] = useState(() => rows.map((row) => ({ ...row })));
  const [approved, setApproved] = useState<Record<number, boolean>>({});
  const existing = useMemo(() => new Set(existingModels.map((model) => model.trim().toLowerCase())), [existingModels]);
  const modelCounts = useMemo(() => {
    const counts = new Map<string, number>();
    draft.forEach((row) => {
      const model = String(row.model || "").trim().toLowerCase();
      if (model) counts.set(model, (counts.get(model) || 0) + 1);
    });
    return counts;
  }, [draft]);
  const issue = (row: Row) => {
    const model = String(row.model || "").trim().toLowerCase();
    if (!model || row.n === "" || row.n == null || !Number.isInteger(+row.n) || +row.n < (bom ? 1 : 0)) return "Complete model and quantity";
    if (!bom && !String(row.name || "").trim()) return "Add a part name";
    if (!bom && existing.has(model)) return "Already in your inventory";
    if ((modelCounts.get(model) || 0) > 1) return "Repeated in this scan";
    return "Ready";
  };
  const ready = draft.filter((row, index) => approved[index] && issue(row) === "Ready");
  const update = (index: number, key: keyof Row, value: string) => {
    setDraft((current) => current.map((row, rowIndex) => rowIndex === index
      ? { ...row, [key]: key === "n" || key === "price" ? (value === "" ? "" : Number(value)) : value }
      : row,
    ));
    setApproved((current) => ({ ...current, [index]: false }));
  };
  return (
    <div className="import-review">
      <p><PencilLine /> Correct each row, then mark it for import. Existing models and uncertain OCR readings are never imported automatically.</p>
      <div className="scroll">
        <table>
          <thead><tr><th>Use</th><th>Part number</th>{!bom && <th>Part name</th>}<th>Qty</th>{!bom && <><th>Brand</th><th>Price</th></>}<th>Check</th></tr></thead>
          <tbody>
            {draft.map((row, index) => {
              const status = issue(row);
              const valid = status === "Ready";
              return (
                <tr key={index} className={valid ? "" : "needs-review"}>
                  <td><input aria-label={`Approve row ${index + 1}`} type="checkbox" disabled={!valid} checked={!!approved[index]} onChange={(event) => setApproved((current) => ({ ...current, [index]: event.target.checked }))} /></td>
                  <td><input aria-label="Part number" value={row.model || ""} onChange={(event) => update(index, "model", event.target.value)} /></td>
                  {!bom && <td><input aria-label="Part name" value={row.name || ""} onChange={(event) => update(index, "name", event.target.value)} /></td>}
                  <td><input aria-label="Quantity" type="number" min={bom ? 1 : 0} value={row.n ?? ""} onChange={(event) => update(index, "n", event.target.value)} /></td>
                  {!bom && <><td><input aria-label="Brand" value={row.brand || ""} onChange={(event) => update(index, "brand", event.target.value)} /></td><td><input aria-label="Price" type="number" min="0" value={row.price ?? ""} onChange={(event) => update(index, "price", event.target.value)} /></td></>}
                  <td><small className={valid ? "review-ready" : "review-issue"}>{valid ? <Check /> : <AlertTriangle />}{status}{row.confidence !== undefined && ` · ${row.confidence}%`}</small></td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>
      <div className="wrap">
        <small>{ready.length} reviewed row{ready.length === 1 ? "" : "s"} ready to import</small>
        <button className="primary" disabled={!ready.length} onClick={() => onImport(ready)}>Import reviewed rows</button>
      </div>
    </div>
  );
}
