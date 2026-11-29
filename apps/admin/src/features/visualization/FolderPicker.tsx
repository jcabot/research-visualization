import { useRef, useState } from "react";

import { directoryPicker, folderFromFiles, inspectFolder, readDirectory, type DatasetFolder, type InspectedFolder } from "./folder";

export function FolderPicker({ onSelect, onFolder, onWorkbook, disabled = false, writable = false, sourceName }: {
  onSelect?: (selection: InspectedFolder) => void;
  onFolder?: (folder: DatasetFolder) => void;
  onWorkbook?: (file: File) => void;
  disabled?: boolean;
  writable?: boolean;
  sourceName?: string;
}) {
  const input = useRef<HTMLInputElement>(null);
  const workbookInput = useRef<HTMLInputElement>(null);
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
    const pick = directoryPicker();
    if (pick) void select(async () => readDirectory(await pick.call(window, { mode: writable ? "readwrite" : "read" })));
    else input.current?.click();
  }

  return (
    <>
      <div className="source-picker">
        {sourceName && <span className="source-name">Selected source: <strong>{sourceName}</strong></span>}
        <button type="button" className="secondary-action" disabled={disabled || checking} onClick={() => {
          if (onWorkbook) workbookInput.current?.click();
          else chooseFolder();
        }}>
          {checking ? "Checking source…" : sourceName ? "Change data source" : onWorkbook ? "Open data source" : "Choose folder"}
        </button>
        {onWorkbook && onFolder && <button type="button" className="secondary-action"
          disabled={disabled || checking} onClick={chooseFolder}>Choose folder</button>}
      </div>
      <input ref={input} hidden type="file" {...{ webkitdirectory: "" }} onChange={(event) => {
        const files = Array.from(event.currentTarget.files ?? []);
        event.currentTarget.value = "";
        void select(() => folderFromFiles(files));
      }} />
      {onWorkbook && <input ref={workbookInput} hidden type="file" accept=".xlsx" onChange={(event) => {
        const file = event.currentTarget.files?.[0];
        event.currentTarget.value = "";
        if (file) onWorkbook(file);
      }} />}
      {error && <span role="alert">{error}</span>}
    </>
  );
}
