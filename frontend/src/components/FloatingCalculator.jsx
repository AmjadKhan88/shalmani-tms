import { useCallback, useEffect, useRef, useState } from "react";
import { Icon } from "./Icon.jsx";

const KEYS = ["AC", "⌫", "%", "÷", "7", "8", "9", "×", "4", "5", "6", "−", "1", "2", "3", "+", "+/−", "0", "00", ".", "="];
const format = (value) => Number.isFinite(value)
  ? new Intl.NumberFormat("en-PK", { maximumFractionDigits: 8 }).format(value)
  : "Error";

export function FloatingCalculator() {
  const [open, setOpen] = useState(false);
  const [display, setDisplay] = useState("0");
  const [stored, setStored] = useState(null);
  const [operator, setOperator] = useState(null);
  const [replace, setReplace] = useState(false);
  const [expression, setExpression] = useState("");
  const [history, setHistory] = useState([]);
  const [position, setPosition] = useState({ x: null, y: null });
  const drag = useRef(null);
  const panel = useRef(null);

  const clampPosition = useCallback((x, y) => {
    const rect = panel.current?.getBoundingClientRect();
    const width = rect?.width || 320;
    const height = rect?.height || 430;
    return { x: Math.max(8, Math.min(x, window.innerWidth - width - 8)), y: Math.max(8, Math.min(y, window.innerHeight - height - 8)) };
  }, []);

  useEffect(() => {
    if (open && position.x === null) {
      setPosition(clampPosition(window.innerWidth - 344, window.innerHeight - 490));
    }
  }, [open, position.x, clampPosition]);

  useEffect(() => {
    const resize = () => setPosition((p) => p.x === null ? p : clampPosition(p.x, p.y));
    window.addEventListener("resize", resize);
    return () => window.removeEventListener("resize", resize);
  }, [clampPosition]);

  const calculate = (a, op, b) => ({ "+": a + b, "−": a - b, "×": a * b, "÷": b === 0 ? NaN : a / b }[op]);

  const press = useCallback((key) => {
    if (/^\d$/.test(key) || key === "00" || key === ".") {
      setDisplay((old) => {
        if (replace) { setReplace(false); return key === "." ? "0." : key === "00" ? "0" : key; }
        if (key === ".") return old.includes(".") ? old : `${old}.`;
        return old === "0" ? key : `${old}${key}`;
      });
      setExpression("");
      return;
    }
    if (key === "AC") { setDisplay("0"); setStored(null); setOperator(null); setExpression(""); setReplace(false); return; }
    if (key === "⌫") { if (!replace) setDisplay((v) => v.length > 1 ? v.slice(0, -1) : "0"); return; }
    if (key === "+/−") { setDisplay((v) => String(Number(v) * -1)); return; }
    if (key === "%") { setDisplay((v) => String(Number(v) / 100)); return; }
    const value = Number(display);
    if (key === "=") {
      if (!operator || stored === null) return;
      const result = calculate(stored, operator, value);
      setExpression(`${format(stored)} ${operator} ${format(value)} =`);
      setDisplay(String(result));
      setHistory((items) => [{ expression: `${format(stored)} ${operator} ${format(value)}`, result }, ...items].slice(0, 4));
      setStored(null); setOperator(null); setReplace(true); return;
    }
    if (stored !== null && operator && !replace) {
      const result = calculate(stored, operator, value);
      setStored(result); setDisplay(String(result));
      setExpression(`${format(result)} ${key}`);
    } else {
      setStored(value); setExpression(`${format(value)} ${key}`);
    }
    setOperator(key); setReplace(true);
  }, [display, operator, replace, stored]);

  useEffect(() => {
    if (!open) return undefined;
    const onKey = (event) => {
      const target = event.target;
      if (target instanceof Element && target.closest("input, textarea, select, [contenteditable='true']")) return;
      const map = { "*": "×", "/": "÷", "-": "−", "+": "+", Enter: "=", "=": "=", Backspace: "⌫", Escape: "Escape", "%": "%" };
      const key = map[event.key] || (event.key.length === 1 && /\d|\./.test(event.key) ? event.key : null);
      if (key === "Escape") setOpen(false);
      else if (key && (KEYS.includes(key) || key === "00")) { event.preventDefault(); press(key); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, press]);

  const handlePointerMove = (event) => {
    if (!drag.current) return;
    setPosition(clampPosition(event.clientX - drag.current.dx, event.clientY - drag.current.dy));
  };
  const handlePointerUp = () => { drag.current = null; };

  const copyResult = async () => {
    try { await navigator.clipboard.writeText(display); } catch { /* Clipboard may be unavailable on non-secure origins. */ }
  };

  return (
    <div className="floating-calculator no-print">
      {open && (
        <section ref={panel} className="calculator-panel" style={position.x === null ? undefined : { left: position.x, top: position.y }} aria-label="Calculator">
          <header className="calculator-header" onPointerDown={(event) => { if (event.target.closest("button")) return; drag.current = { dx: event.clientX - panel.current.getBoundingClientRect().left, dy: event.clientY - panel.current.getBoundingClientRect().top }; event.currentTarget.setPointerCapture(event.pointerId); }} onPointerMove={handlePointerMove} onPointerUp={handlePointerUp} onPointerCancel={handlePointerUp}>
            <span className="calculator-heading"><Icon name="grip" size={16} /><Icon name="calculator" size={17} /> Calculator</span>
            <div className="calculator-tools"><button type="button" aria-label="Copy result" title="Copy result" onClick={copyResult}><Icon name="copy" size={16} /></button><button type="button" aria-label="Close calculator" onClick={() => setOpen(false)}><Icon name="x" size={17} /></button></div>
          </header>
          <div className="calculator-screen"><div className="calculator-expression">{expression || " "}</div><output aria-live="polite">{format(Number(display))}</output></div>
          <div className="calculator-keys">{KEYS.map((key) => <button key={key} type="button" className={`calculator-key ${["÷", "×", "−", "+", "="].includes(key) ? "is-operator" : ""} ${key === "=" ? "is-equals" : ""} ${key === "0" ? "is-zero" : ""}`} onClick={() => press(key)}>{key}</button>)}</div>
          {history.length > 0 && <div className="calculator-history"><span>Recent</span>{history.map((item, index) => <button key={`${item.expression}-${index}`} type="button" title="Reuse result" onClick={() => { setDisplay(String(item.result)); setExpression(item.expression); setStored(null); setOperator(null); setReplace(true); }}>{item.expression} = <b>{format(item.result)}</b></button>)}</div>}
        </section>
      )}
      {!open && <button type="button" className="calculator-launcher" aria-label="Open calculator" onClick={() => setOpen(true)}><Icon name="calculator" size={23} /></button>}
    </div>
  );
}
