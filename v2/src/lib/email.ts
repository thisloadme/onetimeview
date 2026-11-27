import nodemailer from 'nodemailer'

const host = process.env.SMTP_HOST
const port = Number(process.env.SMTP_PORT || 587)
const from = process.env.MAIL_FROM

const transporter =
  host && from
    ? nodemailer.createTransport({
        host,
        port,
        secure: process.env.SMTP_SECURE === 'true' || port === 465,
        auth: process.env.SMTP_USER
          ? { user: process.env.SMTP_USER, pass: process.env.SMTP_PASSWORD }
          : undefined
      })
    : null

export async function sendAccountEmail(
  to: string,
  subject: string,
  text: string
) {
  if (!transporter || !from) throw new Error('SMTP is not configured')
  await transporter.sendMail({ from, to, subject, text })
}
