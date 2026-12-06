import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { performance } from "node:perf_hooks";
import { createApp } from "../src/app.js";
import { createDatabase, seedDatabase } from "../src/shared/db.js";

interface EndpointMetrics {
  endpoint: string;
  iterations: number;
  avgMs: number;
  p50Ms: number;
  p95Ms: number;
  maxMs: number;
}

interface BenchmarkReport {
  timestamp: string;
  dataset: {
    salesCount: number;
    workOrdersCount: number;
    initialPaymentsCount: number;
    commissionMovementsCount: number;
  };
  endpoints: EndpointMetrics[];
  memory: {
    rssMB: number;
    heapUsedMB: number;
    heapTotalMB: number;
  };
}

function round2(n: number): number {
  return Number(n.toFixed(2));
}

function summarize(endpoint: string, samples: number[]): EndpointMetrics {
  const sorted = [...samples].sort((a, b) => a - b);
  const sum = sorted.reduce((acc, v) => acc + v, 0);
  const p50Idx = Math.min(sorted.length - 1, Math.floor(sorted.length * 0.5));
  const p95Idx = Math.min(
    sorted.length - 1,
    Math.ceil(sorted.length * 0.95) - 1,
  );
  const p50 = sorted[p50Idx] ?? 0;
  const p95 = sorted[p95Idx] ?? 0;
  const max = sorted[sorted.length - 1] ?? 0;

  return {
    endpoint,
    iterations: sorted.length,
    avgMs: round2(sum / Math.max(1, sorted.length)),
    p50Ms: round2(p50),
    p95Ms: round2(p95),
    maxMs: round2(max),
  };
}

async function login(
  base: string,
  email: string,
  password: string,
): Promise<string> {
  const res = await fetch(`${base}/api/auth/login`, {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify({ email, password }),
  });
  assert.equal(res.status, 200);
  const body = (await res.json()) as { token: string };
  return body.token;
}

async function measureGet(
  endpoint: string,
  url: string,
  token: string,
  iterations: number,
): Promise<EndpointMetrics> {
  // Warmup
  const warm = await fetch(url, {
    headers: { authorization: `Bearer ${token}` },
  });
  assert.equal(warm.status, 200);
  await warm.arrayBuffer();

  const samples: number[] = [];
  for (let i = 0; i < iterations; i += 1) {
    const start = performance.now();
    const res = await fetch(url, {
      headers: { authorization: `Bearer ${token}` },
    });
    assert.equal(res.status, 200);
    await res.arrayBuffer();
    samples.push(performance.now() - start);
  }
  return summarize(endpoint, samples);
}

async function runBenchmark(): Promise<void> {
  const tempDir = mkdtempSync(join(tmpdir(), "svas-bench-"));
  const dbPath = join(tempDir, "bench.db");
  const db = createDatabase(dbPath);
  seedDatabase(db);

  // Poblar 300 ventas (2 detalles c/u = 600 órdenes), 450 pagos y comisiones
  const SALES_COUNT = 300;
  const ITERATIONS = 20;
  const pendingSaleIds: number[] = [];

  db.exec("BEGIN");
  try {
    const insertClient = db.prepare(
      "INSERT INTO clientes (nombre, telefono, correo) VALUES (?, ?, '')",
    );
    const insertSale = db.prepare(
      `INSERT INTO ventas (
        folio, cliente_id, registrado_por, fecha_venta,
        subtotal, descuento_autorizado, total, estado_venta
      ) VALUES (?, ?, 2, ?, 630, 0, 630, 'VIGENTE')`,
    );
    const insertDetail = db.prepare(
      `INSERT INTO venta_detalles (
        venta_id, servicio_id, servicio_nombre_snap, precio_aplicado,
        trabajador_id, fecha_programada, estado_servicio, fecha_realizacion, confirmado_por
      ) VALUES (?, ?, ?, ?, 1, '2026-11-26', ?, ?, ?)`,
    );
    const insertPayment = db.prepare(
      `INSERT INTO pagos (venta_id, monto, tipo, metodo_pago, fecha_pago, registrado_por)
       VALUES (?, ?, 'PAGO', ?, '2026-11-25', 2)`,
    );
    const insertComm = db.prepare(
      `INSERT INTO movimientos_comision (
        beneficiario_tipo, beneficiario_id, venta_id, venta_detalle_id,
        base_elegible, porcentaje_aplicado, monto, tipo_movimiento
      ) VALUES (?, ?, ?, ?, ?, ?, ?, 'DEVENGADA')`,
    );

    const cliRes = insertClient.run("Cliente Benchmark", "6441999999");
    const clientId = Number(cliRes.lastInsertRowid);

    for (let i = 1; i <= SALES_COUNT; i += 1) {
      const day = String(((i - 1) % 28) + 1).padStart(2, "0");
      const dateStr = `2026-11-${day}`;
      const folio = `V-202611${day}-${String(i).padStart(4, "0")}`;
      const saleRes = insertSale.run(folio, clientId, dateStr);
      const ventaId = Number(saleRes.lastInsertRowid);

      const isDone = i <= 250;
      const status = isDone ? "REALIZADO" : "PROGRAMADO";
      const doneAt = isDone ? "2026-11-26T12:00:00.000Z" : null;
      const confirmedBy = isDone ? 3 : null;

      const d1 = insertDetail.run(
        ventaId,
        1,
        "Corte de cabello",
        180,
        status,
        doneAt,
        confirmedBy,
      );
      const d2 = insertDetail.run(
        ventaId,
        2,
        "Diseño de imagen",
        450,
        status,
        doneAt,
        confirmedBy,
      );

      // Comisión secretaria al vender (5% de 630 = 31.50)
      insertComm.run("SECRETARIA", 2, ventaId, null, 630, 5, 31.5);
      if (isDone) {
        insertComm.run(
          "TRABAJADOR",
          1,
          ventaId,
          Number(d1.lastInsertRowid),
          180,
          10,
          18,
        );
        insertComm.run(
          "TRABAJADOR",
          1,
          ventaId,
          Number(d2.lastInsertRowid),
          450,
          10,
          45,
        );
      }

      // 450 pagos en las primeras 280 ventas (170 liquidadas con 2 pagos + 110 abonos)
      if (i <= 170) {
        insertPayment.run(ventaId, 300, "EFECTIVO");
        insertPayment.run(ventaId, 330, "TARJETA");
      } else if (i <= 280) {
        insertPayment.run(ventaId, 200, "TRANSFERENCIA");
      } else {
        // Ventas 281..300 quedan pendientes para medir POST /api/sales/:id/payments
        pendingSaleIds.push(ventaId);
      }
    }
    db.exec("COMMIT");
  } catch (err) {
    db.exec("ROLLBACK");
    throw err;
  }

  const app = createApp(db);
  const server = await new Promise<ReturnType<typeof app.listen>>((resolve) => {
    const s = app.listen(0, () => resolve(s));
  });
  const addr = server.address();
  const port = typeof addr === "object" && addr ? addr.port : 0;
  const base = `http://127.0.0.1:${port}`;

  try {
    const adminTok = await login(base, "admin@svas.local", "Admin123!");
    const secTok = await login(base, "secretaria@svas.local", "Secre123!");

    const countsRow = db
      .prepare(
        `SELECT
           (SELECT COUNT(*) FROM ventas) AS sales,
           (SELECT COUNT(*) FROM venta_detalles) AS orders,
           (SELECT COUNT(*) FROM pagos) AS payments,
           (SELECT COUNT(*) FROM movimientos_comision) AS movements`,
      )
      .get() as {
      sales: number;
      orders: number;
      payments: number;
      movements: number;
    };

    const salesMetrics = await measureGet(
      "GET /api/sales",
      `${base}/api/sales`,
      secTok,
      ITERATIONS,
    );
    const paymentsSummaryMetrics = await measureGet(
      "GET /api/payments/summary",
      `${base}/api/payments/summary`,
      secTok,
      ITERATIONS,
    );

    // Medir POST /api/sales/:id/payments en 20 ventas con saldo pendiente
    const postSamples: number[] = [];
    for (let i = 0; i < ITERATIONS; i += 1) {
      const targetSaleId = pendingSaleIds[i];
      assert.ok(targetSaleId !== undefined);
      const start = performance.now();
      const res = await fetch(`${base}/api/sales/${targetSaleId}/payments`, {
        method: "POST",
        headers: {
          "content-type": "application/json",
          authorization: `Bearer ${secTok}`,
        },
        body: JSON.stringify({
          monto: 150,
          metodoPago: "EFECTIVO",
          fechaPago: "2026-11-28",
        }),
      });
      assert.equal(res.status, 201);
      await res.arrayBuffer();
      postSamples.push(performance.now() - start);
    }
    const postPaymentMetrics = summarize(
      "POST /api/sales/:id/payments",
      postSamples,
    );

    const workOrdersMetrics = await measureGet(
      "GET /api/work-orders",
      `${base}/api/work-orders`,
      adminTok,
      ITERATIONS,
    );
    const commissionsMetrics = await measureGet(
      "GET /api/commissions",
      `${base}/api/commissions`,
      adminTok,
      ITERATIONS,
    );
    const incomeMetrics = await measureGet(
      "GET /api/reports/income",
      `${base}/api/reports/income`,
      adminTok,
      ITERATIONS,
    );

    const mem = process.memoryUsage();
    const report: BenchmarkReport = {
      timestamp: new Date().toISOString(),
      dataset: {
        salesCount: countsRow.sales,
        workOrdersCount: countsRow.orders,
        initialPaymentsCount: countsRow.payments,
        commissionMovementsCount: countsRow.movements,
      },
      endpoints: [
        salesMetrics,
        paymentsSummaryMetrics,
        postPaymentMetrics,
        workOrdersMetrics,
        commissionsMetrics,
        incomeMetrics,
      ],
      memory: {
        rssMB: round2(mem.rss / (1024 * 1024)),
        heapUsedMB: round2(mem.heapUsed / (1024 * 1024)),
        heapTotalMB: round2(mem.heapTotal / (1024 * 1024)),
      },
    };

    console.log(JSON.stringify(report, null, 2));
  } finally {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    db.close();
    rmSync(tempDir, { recursive: true, force: true });
  }
}

runBenchmark().catch((err) => {
  console.error("BENCHMARK FAILED:", err);
  process.exit(1);
});
