import { useRef, useState } from "react";

import { directoryPicker, folderFromFiles, inspectFolder, readDirectory, type DatasetFolder, type InspectedFolder } from "./folder";

export function FolderPicker({ onSelect, onFolder, onWorkbook, disabled = false, sourceName }: {
  onSelect?: (selection: InspectedFolder) => void;
  onFolder?: (folder: DatasetFolder) => void;
  onWorkbook?: (file: File) => void;
  disabled?: boolean;
  sourceName?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const workbookInput = useRef<HTMLInputElement>(null);
  const dialog = useRef<HTMLDialogElement>(null);
  const [checking, setChecking] = useState(false);
  const [error, setError] = useState<string>();

  async function select(read: () => Promise<DatasetFolder> | DatasetFolder) {
    setChecking(true);
    setError(undefined);
    try {
      const folder = await read();
      if (onFolder) onFolder(folder);
      else if (onSelect) onSelect(await inspectFolder(folder));
    } catch (caught) {
      if (!(caught instanceof Error && caught.name === "AbortError")) {
        setError("Could not read the selected folder.");
      }
    } finally {
      setChecking(false);
    }
  }

  function chooseFolder() {
    dialog.current?.close();
    const pick = directoryPicker();
    if (pick) void select(async () => readDirectory(await pick.call(window)));
    else input.current?.click();
  }

  return (
    <>
      <div className="source-picker">
        {sourceName && <span className="source-name">Selected source: <strong>{sourceName}</strong></span>}
        <button type="button" className="secondary-action" disabled={disabled || checking} onClick={() => {
          if (onWorkbook) dialog.current?.showModal();
          else chooseFolder();
        }}>
          {checking ? "Checking source…" : sourceName ? "Change data source" : "Open data source"}
        </button>
      </div>
      <input ref={input} hidden type="file" {...{ webkitdirectory: "" }} onChange={(event) => {
        const files = Array.from(event.currentTarget.files ?? []);
        event.currentTarget.value = "";
        if (files.length) void select(() => folderFromFiles(files));
      }} />
      {onWorkbook && <>
        <input ref={workbookInput} hidden type="file" accept=".xlsx" onChange={(event) => {
          const file = event.currentTarget.files?.[0];
          event.currentTarget.value = "";
          if (file) onWorkbook(file);
        }} />
        <dialog ref={dialog} className="folder-dialog" aria-label="Open publication workbook">
          <h2>Open publication workbook</h2>
          <div className="folder-dialog-actions">
            <button type="button" className="secondary-action" onClick={() => dialog.current?.close()}>Cancel</button>
            <button type="button" className="secondary-action" onClick={chooseFolder}>Choose folder</button>
            <button type="button" className="primary-action" onClick={() => {
              dialog.current?.close();
              workbookInput.current?.click();
            }}>Choose Excel file</button>
          </div>
        </dialog>
      </>}
      {error && <span role="alert">{error}</span>}
    </>
  );
}
