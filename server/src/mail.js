import nodemailer from "nodemailer";

const DEFAULT_INBOX = "zamanuog@gmail.com";

const captured = [];

function singleLine(value) {
  return String(value || "").replace(/[\r\n\u0000]+/g, " ").trim();
}

export function contactRecipient() {
  const configured = singleLine(process.env.MAIL_TO || DEFAULT_INBOX);
  return configured || DEFAULT_INBOX;
}

export function mailFromAddress() {
  const configured = singleLine(process.env.MAIL_FROM || process.env.MAIL_SMTP_USER || contactRecipient());
  return configured || DEFAULT_INBOX;
}

function mailOrigin() {
  const configured = singleLine(process.env.SITE_URL || "");
  if (/^https:\/\//i.test(configured) && !/localhost|127\.0\.0\.1/i.test(configured)) {
    return configured.replace(/\/$/, "");
  }
  return "https://zamanadil.com";
}

export function buildContactMail(enquiry) {
  const lines = [
    `Name: ${enquiry.name}`,
    `Email: ${enquiry.email}`,
    enquiry.organisation ? `Institution: ${enquiry.organisation}` : "",
    enquiry.country ? `Country: ${enquiry.country}` : "",
    `Nature of enquiry: ${enquiry.enquiry}`,
    "",
    enquiry.message,
  ].filter((line) => line !== "");

  return {
    to: contactRecipient(),
    replyTo: singleLine(enquiry.email),
    subject: singleLine(`[zamanadil.com] ${enquiry.subject}`).slice(0, 200),
    text: lines.join("\n"),
  };
}

export function takeCapturedMail() {
  return captured.splice(0, captured.length);
}

export function resetMailState() {
  captured.length = 0;
}

function smtpConfigured() {
  return Boolean(singleLine(process.env.MAIL_SMTP_USER) && singleLine(process.env.MAIL_SMTP_PASS));
}

async function sendSmtp({ to, subject, text, replyTo, from }) {
  const user = singleLine(process.env.MAIL_SMTP_USER);
  const pass = singleLine(process.env.MAIL_SMTP_PASS);
  const host = singleLine(process.env.MAIL_SMTP_HOST) || "smtp.gmail.com";
  const port = Number(process.env.MAIL_SMTP_PORT || 465);
  const transporter = nodemailer.createTransport({
    host,
    port,
    secure: port === 465,
    auth: { user, pass },
  });
  await transporter.sendMail({
    from: from || mailFromAddress(),
    to,
    subject,
    text,
    replyTo: replyTo || mailFromAddress(),
  });
  return { sent: true, via: "smtp" };
}

export async function sendContactEmail(enquiry) {
  const message = buildContactMail(enquiry);
  if (process.env.NODE_ENV === "test") {
    captured.push(message);
    return { sent: false, captured: true };
  }

  if (smtpConfigured()) {
    await sendSmtp({
      to: message.to,
      subject: message.subject,
      text: message.text,
      replyTo: message.replyTo,
      from: mailFromAddress(),
    });
    return { sent: true, via: "smtp" };
  }

  const origin = mailOrigin();
  const response = await fetch(`https://formsubmit.co/ajax/${encodeURIComponent(message.to)}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Accept: "application/json",
      Origin: origin,
      Referer: `${origin}/contact`,
    },
    body: JSON.stringify({
      _subject: message.subject,
      _template: "table",
      _captcha: "false",
      _replyto: message.replyTo,
      name: enquiry.name,
      email: enquiry.email,
      institution: enquiry.organisation || "",
      country: enquiry.country || "",
      enquiry: enquiry.enquiry,
      message: enquiry.message,
    }),
  });

  const payload = await response.json().catch(() => ({}));
  if (!response.ok || String(payload.success) !== "true") {
    const detail = singleLine(payload.message) || "The mail service did not accept the enquiry.";
    if (/activation/i.test(detail)) {
      throw new Error(`Open the activation email sent to ${message.to}, then new contact messages will be delivered there.`);
    }
    throw new Error(detail);
  }
  return { sent: true, via: "formsubmit" };
}

export async function sendDeskReply({ to, subject, text, inReplyToSubject }) {
  const recipient = singleLine(to);
  if (!recipient || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(recipient)) {
    throw new Error("That enquiry does not include a valid email address.");
  }
  const body = singleLine(text) ? String(text).replace(/\u0000/g, "").trim() : "";
  if (!body) throw new Error("Write a reply before sending.");
  if (body.length > 5000) throw new Error("The reply is too long.");

  const from = mailFromAddress();
  const mailSubject = singleLine(subject || `Re: ${inReplyToSubject || "your message"}`).slice(0, 200);
  const message = { to: recipient, from, subject: mailSubject, text: body, replyTo: from };

  if (process.env.NODE_ENV === "test") {
    captured.push(message);
    return { sent: false, captured: true, from };
  }

  if (!smtpConfigured()) {
    throw new Error(
      "Set MAIL_SMTP_USER and MAIL_SMTP_PASS (Gmail app password for zamanuog@gmail.com) to send replies from the desk."
    );
  }

  await sendSmtp({
    to: recipient,
    subject: mailSubject,
    text: body,
    replyTo: from,
    from,
  });
  return { sent: true, via: "smtp", from };
}
