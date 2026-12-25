import { escapeHtml } from "../utils/html.js";
import { monthLabel } from "../utils/month.js";

const COMPANY_NAME = "Geo Shalmani Carriage Company";
const COMPANY_ADDRESS = "Iskanderabad Road, Gulen Khel, Mianwali";

function money(value) {
  return `PKR ${Number(value || 0).toLocaleString("en-PK")}`;
}

function layout({ title, preheader = "", body }) {
  return `<!doctype html>
<html>
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1">
    <title>${escapeHtml(title)}</title>
  </head>
  <body style="margin:0;padding:0;background:#f1f5f9;font-family:Arial,Helvetica,sans-serif;color:#0f172a">
    <div style="display:none;max-height:0;overflow:hidden;opacity:0">${escapeHtml(preheader)}</div>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="background:#f1f5f9;padding:24px 12px">
      <tr>
        <td align="center">
          <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="max-width:640px;background:#ffffff;border:1px solid #e2e8f0;border-radius:10px;overflow:hidden">
            <tr>
              <td style="background:#0a2547;padding:20px 24px;color:#ffffff">
                <div style="font-size:11px;letter-spacing:.16em;text-transform:uppercase;color:#93c5fd">Geo Shalmani TMS</div>
                <div style="font-size:20px;font-weight:700;margin-top:4px">${escapeHtml(title)}</div>
              </td>
            </tr>
            <tr><td style="padding:24px">${body}</td></tr>
            <tr>
              <td style="padding:16px 24px;background:#f8fafc;border-top:1px solid #e2e8f0;font-size:11px;line-height:1.7;color:#64748b">
                ${escapeHtml(COMPANY_NAME)}<br>${escapeHtml(COMPANY_ADDRESS)}<br>
                This is an automated message from Geo Shalmani TMS.
              </td>
            </tr>
          </table>
        </td>
      </tr>
    </table>
  </body>
</html>`;
}

export function salaryStatementTemplate({ driver, current, records, totals, monthKey }) {
  const period = monthKey ? monthLabel(monthKey) : monthLabel(current.monthKey);
  const totalDebit = (records || []).reduce(
    (sum, record) => sum + Number(record.salary || 0) - Number(record.debit || 0),
    0
  );
  const totalCredit = (records || []).reduce(
    (sum, record) => sum + Number(record.paid ?? Number(record.advance || 0) + Number(record.amountPaid || 0)),
    0
  );
  const currentDebit = Number(current.salary || 0) - Number(current.debit || 0);
  const currentCredit =
    current.paid ?? Number(current.advance || 0) + Number(current.amountPaid || 0);
  const rows = (records || [])
    .map(
      (record) => `<tr>
        <td style="padding:7px 8px;border-bottom:1px solid #e2e8f0">${escapeHtml(record.monthKey)}</td>
        <td style="padding:7px 8px;border-bottom:1px solid #e2e8f0;text-align:right">${money(Number(record.salary || 0) - Number(record.debit || 0))}</td>
        <td style="padding:7px 8px;border-bottom:1px solid #e2e8f0;text-align:right">${money(record.paid ?? Number(record.advance || 0) + Number(record.amountPaid || 0))}</td>
        <td style="padding:7px 8px;border-bottom:1px solid #e2e8f0;text-align:right">${money(record.remaining)}</td>
      </tr>`
    )
    .join("");

  const body = `
    <p style="margin:0 0 14px;font-size:14px">Salary statement for <strong>${escapeHtml(driver.name)}</strong> (${escapeHtml(driver.role)}).</p>
    <table role="presentation" width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;font-size:12px">
      <tr>
        <td style="padding:10px 12px;background:#f8fafc;border:1px solid #e2e8f0"><strong>Period</strong><br>${escapeHtml(period)}</td>
        <td style="padding:10px 12px;background:#f8fafc;border:1px solid #e2e8f0"><strong>Debit (due)</strong><br>${money(currentDebit)}</td>
        <td style="padding:10px 12px;background:#f8fafc;border:1px solid #e2e8f0"><strong>Credit (paid)</strong><br>${money(currentCredit)}</td>
        <td style="padding:10px 12px;background:#f8fafc;border:1px solid #e2e8f0"><strong>Remaining</strong><br>${money(current.remaining)}</td>
      </tr>
    </table>
    <h3 style="font-size:13px;margin:22px 0 8px">Salary records</h3>
    <table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;font-size:11px">
      <thead>
        <tr style="background:#0a2547;color:#fff">
          <th align="left" style="padding:7px 8px">Month</th>
          <th align="right" style="padding:7px 8px">Debit</th>
          <th align="right" style="padding:7px 8px">Credit</th>
          <th align="right" style="padding:7px 8px">Remaining</th>
        </tr>
      </thead>
      <tbody>${rows || '<tr><td colspan="4" style="padding:12px;text-align:center;color:#64748b">No records.</td></tr>'}</tbody>
      <tfoot>
        <tr style="background:#f8fafc;font-weight:700">
          <td style="padding:8px">Total</td>
          <td style="padding:8px;text-align:right">${money(totalDebit)}</td>
          <td style="padding:8px;text-align:right">${money(totalCredit)}</td>
          <td style="padding:8px;text-align:right">${money(totals.remaining)}</td>
        </tr>
      </tfoot>
    </table>
    <p style="margin:18px 0 0;font-size:11px;color:#64748b">All amounts are in PKR. A negative remaining balance means the driver has been paid more than the salary due.</p>`;

  return {
    subject: `Salary statement - ${driver.name} - ${period}`,
    html: layout({ title: "Salary statement", preheader: `Salary statement for ${period}`, body }),
    text: [
      `Salary statement - ${driver.name} (${driver.role})`,
      `Period: ${period}`,
      `Debit (due): ${money(currentDebit)}`,
      `Credit (paid): ${money(currentCredit)}`,
      `Remaining: ${money(current.remaining)}`,
      "",
      ...(records || []).map(
        (record) =>
          `${record.monthKey}: debit ${money(Number(record.salary || 0) - Number(record.debit || 0))}, credit ${money(record.paid ?? Number(record.advance || 0) + Number(record.amountPaid || 0))}, remaining ${money(record.remaining)}`
      ),
      "",
      `Outstanding across all months: ${money(totals.remaining)}`,
    ].join("\n"),
  };
}

export function paymentReminderTemplate({ payment }) {
  const body = `
    <p style="margin:0 0 14px;font-size:14px">A customer receivable is still outstanding.</p>
    <table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;font-size:12px">
      <tr><td style="padding:8px 10px;border:1px solid #e2e8f0;background:#f8fafc"><strong>Customer</strong></td><td style="padding:8px 10px;border:1px solid #e2e8f0">${escapeHtml(payment.customerName)}</td></tr>
      <tr><td style="padding:8px 10px;border:1px solid #e2e8f0;background:#f8fafc"><strong>Vehicle</strong></td><td style="padding:8px 10px;border:1px solid #e2e8f0">${escapeHtml(payment.vehicleNumber)}</td></tr>
      <tr><td style="padding:8px 10px;border:1px solid #e2e8f0;background:#f8fafc"><strong>Contact</strong></td><td style="padding:8px 10px;border:1px solid #e2e8f0">${escapeHtml(payment.contact || "-")}</td></tr>
      <tr><td style="padding:8px 10px;border:1px solid #e2e8f0;background:#f8fafc"><strong>Total</strong></td><td style="padding:8px 10px;border:1px solid #e2e8f0">${money(payment.totalAmount)}</td></tr>
      <tr><td style="padding:8px 10px;border:1px solid #e2e8f0;background:#f8fafc"><strong>Received</strong></td><td style="padding:8px 10px;border:1px solid #e2e8f0">${money(payment.receivedTotal)}</td></tr>
      <tr><td style="padding:8px 10px;border:1px solid #e2e8f0;background:#f8fafc"><strong>Pending</strong></td><td style="padding:8px 10px;border:1px solid #e2e8f0;font-weight:700">${money(payment.pending)}</td></tr>
      <tr><td style="padding:8px 10px;border:1px solid #e2e8f0;background:#f8fafc"><strong>Due date</strong></td><td style="padding:8px 10px;border:1px solid #e2e8f0">${payment.dueDate ? new Date(payment.dueDate).toISOString().slice(0, 10) : "-"}</td></tr>
    </table>
    <p style="margin:16px 0 0;font-size:11px;color:#64748b">Please record the receipt in Geo Shalmani TMS when payment is received.</p>`;

  return {
    subject: `Payment reminder - ${payment.customerName} - ${payment.vehicleNumber}`,
    html: layout({ title: "Payment reminder", preheader: `${money(payment.pending)} pending`, body }),
    text: [
      `Payment reminder - ${payment.customerName}`,
      `Vehicle: ${payment.vehicleNumber}`,
      `Total: ${money(payment.totalAmount)}`,
      `Received: ${money(payment.receivedTotal)}`,
      `Pending: ${money(payment.pending)}`,
      payment.dueDate ? `Due date: ${new Date(payment.dueDate).toISOString().slice(0, 10)}` : "",
    ]
      .filter(Boolean)
      .join("\n"),
  };
}

export function paymentReceiptTemplate({ payment, receipt }) {
  const body = `
    <p style="margin:0 0 14px;font-size:14px">A receipt has been recorded for <strong>${escapeHtml(payment.customerName)}</strong>.</p>
    <table width="100%" cellpadding="0" cellspacing="0" style="border-collapse:collapse;font-size:12px">
      <tr><td style="padding:8px 10px;border:1px solid #e2e8f0;background:#f8fafc"><strong>Vehicle</strong></td><td style="padding:8px 10px;border:1px solid #e2e8f0">${escapeHtml(payment.vehicleNumber)}</td></tr>
      <tr><td style="padding:8px 10px;border:1px solid #e2e8f0;background:#f8fafc"><strong>Receipt amount</strong></td><td style="padding:8px 10px;border:1px solid #e2e8f0;font-weight:700">${money(receipt.amount)}</td></tr>
      <tr><td style="padding:8px 10px;border:1px solid #e2e8f0;background:#f8fafc"><strong>Method</strong></td><td style="padding:8px 10px;border:1px solid #e2e8f0">${escapeHtml(receipt.method || "Bank")}</td></tr>
      <tr><td style="padding:8px 10px;border:1px solid #e2e8f0;background:#f8fafc"><strong>Pending after receipt</strong></td><td style="padding:8px 10px;border:1px solid #e2e8f0">${money(Math.max(0, payment.totalAmount - payment.receivedTotal))}</td></tr>
    </table>`;

  return {
    subject: `Payment receipt - ${payment.customerName} - ${money(receipt.amount)}`,
    html: layout({ title: "Payment receipt", preheader: `${money(receipt.amount)} received`, body }),
    text: `Receipt of ${money(receipt.amount)} recorded for ${payment.customerName} (${payment.vehicleNumber}).`,
  };
}
