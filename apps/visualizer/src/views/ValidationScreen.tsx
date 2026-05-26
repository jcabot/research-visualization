import { useState } from "react";
import { AlertTriangle, ChevronDown, ChevronUp, X } from "lucide-react";
import type { PackageValidationResult } from "@research-vis/schema";

export function ValidationScreen({ validation }: { validation: PackageValidationResult }) {
  const [expanded, setExpanded] = useState(false);
  const [dismissed, setDismissed] = useState(false);

  if (validation.ok || dismissed) return null;

  return (
    <div className="validation-screen">
      <div style={{ display: "flex", alignItems: "center", justifyContent: "center", gap: 8 }}>
        <AlertTriangle size={20} />
        <h1 style={{ margin: 0, fontSize: "1rem" }}>
          {validation.errors.length} validation issue{validation.errors.length !== 1 ? "s" : ""}
        </h1>
        <button
          style={{ marginLeft: 8, cursor: "pointer", background: "none", border: "none", color: "inherit", display: "flex" }}
          onClick={() => setExpanded((v) => !v)}
          aria-label={expanded ? "Collapse" : "Expand"}
        >
          {expanded ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
        </button>
        <button
          style={{ marginLeft: 4, cursor: "pointer", background: "none", border: "none", color: "inherit", display: "flex" }}
          onClick={() => setDismissed(true)}
          aria-label="Dismiss"
        >
          <X size={16} />
        </button>
      </div>

      {expanded && (
        <div className="validation-list">
          {validation.errors.map((err, i) => (
            <div key={i} className="validation-error">
              <AlertTriangle size={14} />
              <span>{err}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
