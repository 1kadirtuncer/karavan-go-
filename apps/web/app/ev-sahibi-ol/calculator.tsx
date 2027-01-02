"use client";

import { formatTL } from "@karavan/shared";
import { useState } from "react";

export function Calculator() {
  const [price, setPrice] = useState(3000);
  const [days, setDays] = useState(8);
  return (
    <div className="card calculator">
      <h2>Ne kadar kazanırım?</h2>
      <div className="field">
        <label htmlFor="price">
          Günlük ücretin: <strong>{formatTL(price * 100)}</strong>
        </label>
        <input id="price" type="range" min={1000} max={10000} step={100} value={price} onChange={(e) => setPrice(Number(e.target.value))} />
      </div>
      <div className="field">
        <label htmlFor="days">
          Ayda kirada geçen gün: <strong>{days}</strong>
        </label>
        <input id="days" type="range" min={1} max={30} value={days} onChange={(e) => setDays(Number(e.target.value))} />
      </div>
      <p className="meta">Aylık tahmini kazancın</p>
      <p className="total" aria-live="polite">
        {formatTL(price * days * 100)}
      </p>
      <p className="hint">Platform komisyonu kesilmez. Bu bir tahmindir; vergi ve araç masrafları hesaba katılmaz.</p>
    </div>
  );
}
