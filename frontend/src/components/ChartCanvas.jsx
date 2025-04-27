import { useEffect, useRef } from "react";
import Chart from "chart.js/auto";

export function ChartCanvas({ type = "bar", data, options, className = "" }) {
  const canvasRef = useRef(null);
  const chartRef = useRef(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !data) return undefined;
    const chart = new Chart(canvas, { type, data, options });
    chartRef.current = chart;
    return () => {
      chart.destroy();
      chartRef.current = null;
    };
  }, [type, data, options]);

  return <canvas ref={canvasRef} className={className} />;
}
