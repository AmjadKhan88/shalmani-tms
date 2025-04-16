import { transporter, mailFrom, isMailConfigured } from "../../config/mailer.js";
import { EmailLog } from "../../utils/email-log.model.js";
import { AppError } from "../../utils/AppError.js";

async function sendEmail({ to, subject, html, text, template, relatedType, relatedId }) {
  const log = await EmailLog.create({
    to,
    subject,
    template,
    status: "queued",
    relatedType: relatedType || "",
    relatedId: relatedId || null,
  });

  if (!isMailConfigured || !transporter) {
    const error = "Gmail SMTP is not configured on this server.";
    log.status = "failed";
    log.error = error;
    await log.save();
    return { status: "failed", error, logId: String(log._id), to, subject };
  }

  try {
    const info = await transporter.sendMail({
      from: mailFrom,
      to,
      subject,
      html,
      text,
    });
    log.status = "sent";
    log.providerId = info.messageId || "";
    log.sentAt = new Date();
    await log.save();
    return {
      status: "sent",
      logId: String(log._id),
      to,
      subject,
      providerId: log.providerId,
    };
  } catch (error) {
    log.status = "failed";
    log.error = String(error.message || error).slice(0, 1000);
    await log.save();
    return {
      status: "failed",
      error: log.error,
      logId: String(log._id),
      to,
      subject,
    };
  }
}

export async function sendTemplatedEmail({
  to,
  template,
  templateName = "notification",
  relatedType,
  relatedId,
}) {
  const { subject, html, text } = template;
  return sendEmail({
    to,
    subject,
    html,
    text,
    template: templateName,
    relatedType,
    relatedId,
  });
}

export async function sendTestEmail({ to }) {
  if (!to) throw new AppError("A recipient email is required.", 400);
  return sendEmail({
    to,
    subject: "Geo Shalmani TMS - test email",
    template: "test",
    html: `<p>This is a test email from Geo Shalmani TMS.</p>`,
    text: "This is a test email from Geo Shalmani TMS.",
  });
}

export const emailService = { sendEmail, sendTemplatedEmail, sendTestEmail };
