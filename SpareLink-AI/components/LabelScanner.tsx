import React, { useRef, useState } from "react";
import PhotoPicker from "./PhotoPicker";
import { scanInventory } from "../sync";

export default function LabelScanner({ register, lang, onSearch, onAdd, onReview }: {
  register: boolean;
  lang: string;
  onSearch: (model: string) => void;
  onAdd: (row: any, photo: string) => void;
  onReview: (rows: any[]) => void;
}) {
  const [file, setFile] = useState<File | null>(null);
  const [photo, setPhoto] = useState("");
  const [result, setResult] = useState<any>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const selectionVersion = useRef(0);
  async function scan() {
    if (!file || busy) return;
    setBusy(true);
    setError("");
    setResult(null);
    const version = selectionVersion.current;
    try {
      const data = await scanInventory(file, lang === "हिन्दी" ? "eng+hin" : lang === "मराठी" ? "eng+mar" : "eng", register ? "register" : "label");
      if (version !== selectionVersion.current) return;
      setResult(data);
      if (!data.rows?.length) setError(register ? "No complete rows found. Try a clear image with part numbers and quantities." : "No part number found. Try a sharper, well-lit close-up of the label.");
    } catch (reason: any) {
      if (version === selectionVersion.current) setError(reason?.message || "Unable to scan this image. Check that the local API is running.");
    } finally {
      setBusy(false);
    }
  }
  return <div className="label-scanner">
    <p>{register ? "Photograph the register with its column headings and quantities visible." : "Photograph the label close up, with the printed part number clearly visible."} Check the result before using it.</p>
    <PhotoPicker disabled={busy} onSelect={(selected, thumbnail) => { selectionVersion.current++; setFile(selected); setPhoto(thumbnail); setResult(null); setError(""); }} />
    {file && <small>Selected: {file.name}</small>}
    <div className="wrap"><button className="primary" type="button" disabled={!file || busy} onClick={scan}>{busy ? "Scanning…" : "Scan image"}</button></div>
    {error && <p role="alert">{error}</p>}
    {!!result?.rows?.length && <>
      <div className="scroll"><table><thead><tr><th>Part number</th><th>Part name</th>{register && <th>Qty</th>}<th>Confidence</th><th>Action</th></tr></thead><tbody>
        {result.rows.map((row: any, index: number) => <tr key={index}>
          <td>{row.model}</td><td>{row.name || "—"}</td>{register && <td>{row.n}</td>}<td>{row.confidence}%</td>
          <td>{!register && <div className="wrap"><button type="button" onClick={() => onSearch(row.model)}>Find part</button><button type="button" onClick={() => onAdd(row, photo)}>Add part</button></div>}</td>
        </tr>)}
      </tbody></table></div>
      {register && <button type="button" onClick={() => onReview(result.rows)}>Review rows for import</button>}
    </>}
    {result?.warnings?.map((warning: string, index: number) => <small key={index}>{warning}</small>)}
  </div>;
}
