import nodemailer from "nodemailer";
import { env } from "./env.js";

export const isMailConfigured = env.mailConfigured;

export const transporter = isMailConfigured
  ? nodemailer.createTransport({
      service: "gmail",
      auth: {
        user: env.GMAIL_USER,
        pass: env.GMAIL_APP_PASSWORD,
      },
    })
  : null;

export const mailFrom =
  env.MAIL_FROM || (env.GMAIL_USER ? `Geo Shalmani TMS <${env.GMAIL_USER}>` : "");

export default transporter;
