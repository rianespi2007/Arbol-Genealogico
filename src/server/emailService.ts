import nodemailer from 'nodemailer';

export interface EmailProviderStatus {
  configured: boolean;
  provider: 'resend' | 'smtp' | null;
  fromAddress: string | null;
}

function escapeHtml(value: string): string {
  return value
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

export function getEmailProviderStatus(): EmailProviderStatus {
  const resendKey = (process.env.RESEND_API_KEY || '').trim();
  if (resendKey) {
    return {
      configured: true,
      provider: 'resend',
      fromAddress: (process.env.RESEND_FROM || '').trim() || 'Archivo Familiar <onboarding@resend.dev>',
    };
  }

  const smtpHost = (process.env.SMTP_HOST || '').trim();
  const smtpUser = (process.env.SMTP_USER || '').trim();
  const smtpPass = (process.env.SMTP_PASS || '').trim();
  if (smtpHost && smtpUser && smtpPass) {
    return {
      configured: true,
      provider: 'smtp',
      fromAddress: (process.env.SMTP_FROM || '').trim() || smtpUser,
    };
  }

  return {
    configured: false,
    provider: null,
    fromAddress: null,
  };
}

export async function sendTransactionalEmail(params: {
  to: string | string[];
  subject: string;
  text: string;
  html: string;
}): Promise<void> {
  const status = getEmailProviderStatus();
  if (!status.configured || !status.provider || !status.fromAddress) {
    throw new Error(
      'El servicio de correo no está configurado en el servidor (RESEND_API_KEY o SMTP_HOST/SMTP_USER/SMTP_PASS).'
    );
  }

  const recipients = Array.isArray(params.to) ? params.to : [params.to];

  if (status.provider === 'resend') {
    const apiKey = (process.env.RESEND_API_KEY || '').trim();
    const res = await fetch('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from: status.fromAddress,
        to: recipients,
        subject: params.subject,
        text: params.text,
        html: params.html,
      }),
    });

    if (!res.ok) {
      const errBody = await res.text().catch(() => '');
      throw new Error(`Error al enviar correo con Resend (${res.status}): ${errBody || res.statusText}`);
    }
    return;
  }

  const port = Number(process.env.SMTP_PORT || 587);
  const secure =
    process.env.SMTP_SECURE === 'true' || (process.env.SMTP_SECURE !== 'false' && port === 465);

  const transporter = nodemailer.createTransport({
    host: (process.env.SMTP_HOST || '').trim(),
    port,
    secure,
    auth: {
      user: (process.env.SMTP_USER || '').trim(),
      pass: (process.env.SMTP_PASS || '').trim(),
    },
  });

  await transporter.sendMail({
    from: status.fromAddress,
    to: recipients.join(', '),
    subject: params.subject,
    text: params.text,
    html: params.html,
  });
}

function renderEmailShell(title: string, bodyHtml: string, familyName: string): string {
  return `
  <div style="background:#FBF9F5;padding:32px 16px;font-family:-apple-system,BlinkMacSystemFont,'Segoe UI',Roboto,sans-serif;color:#1C1917;">
    <div style="max-width:560px;margin:0 auto;background:#FFFFFF;border:1px solid #E4DDD0;border-radius:12px;padding:32px;">
      <p style="margin:0 0 8px 0;font-size:11px;letter-spacing:0.12em;text-transform:uppercase;color:#785E3A;font-weight:600;">
        ${escapeHtml(familyName)}
      </p>
      <h1 style="margin:0 0 18px 0;font-size:24px;line-height:1.25;color:#1C1917;font-family:Georgia,serif;">
        ${escapeHtml(title)}
      </h1>
      ${bodyHtml}
      <hr style="margin:28px 0 16px 0;border:none;border-top:1px solid #E4DDD0;" />
      <p style="margin:0;font-size:12px;color:#78716C;line-height:1.5;">
        Mensaje automático de seguridad de ${escapeHtml(familyName)}. Si no reconoces esta solicitud, ignora este mensaje.
      </p>
    </div>
  </div>`;
}

export async function sendVerificationPinEmail(params: {
  to: string;
  fullName: string;
  familyName: string;
  pin: string;
}): Promise<void> {
  const safeName = escapeHtml(params.fullName);
  const safePin = escapeHtml(params.pin);

  const html = renderEmailShell(
    'Código PIN de verificación',
    `<p style="margin:0 0 14px 0;font-size:14px;line-height:1.6;color:#44403C;">
      Hola <strong>${safeName}</strong>, ingresa el siguiente código PIN de 6 dígitos para confirmar tu correo electrónico y enviar tu solicitud de acceso:
    </p>
    <div style="margin:20px 0;padding:18px;background:#FBF9F5;border:1px solid #E4DDD0;border-radius:10px;text-align:center;">
      <span style="font-family:monospace;font-size:32px;letter-spacing:0.28em;font-weight:700;color:#14532D;">
        ${safePin}
      </span>
    </div>
    <p style="margin:0;font-size:13px;line-height:1.5;color:#57534E;">
      Este código caduca en <strong>10 minutos</strong> y permite un máximo de 5 intentos. No compartas este PIN con terceros.
    </p>`,
    params.familyName
  );

  const text = `Hola ${params.fullName},\n\nTu código PIN de verificación para ${params.familyName} es: ${params.pin}\n\nEste código caduca en 10 minutos.`;

  await sendTransactionalEmail({
    to: params.to,
    subject: `${params.pin} es tu PIN de verificación — ${params.familyName}`,
    text,
    html,
  });
}

export async function sendAdminApprovalRequestEmail(params: {
  toAdminEmails: string[];
  requesterName: string;
  requesterEmail: string;
  familyName: string;
  reviewUrl: string;
}): Promise<void> {
  if (params.toAdminEmails.length === 0) return;

  const safeReqName = escapeHtml(params.requesterName);
  const safeReqEmail = escapeHtml(params.requesterEmail);
  const safeUrl = escapeHtml(params.reviewUrl);

  const html = renderEmailShell(
    'Nueva solicitud de registro pendiente',
    `<p style="margin:0 0 14px 0;font-size:14px;line-height:1.6;color:#44403C;">
      Un usuario verificó su correo electrónico mediante PIN y solicita permiso para acceder con cuenta registrada:
    </p>
    <div style="margin:16px 0;padding:16px;background:#FBF9F5;border:1px solid #E4DDD0;border-radius:10px;font-size:14px;">
      <div style="margin-bottom:6px;"><strong>Nombre:</strong> ${safeReqName}</div>
      <div><strong>Correo verificado:</strong> ${safeReqEmail}</div>
    </div>
    <p style="margin:0 0 18px 0;font-size:14px;line-height:1.6;color:#44403C;">
      La cuenta permanecerá bloqueada hasta que autorices o rechaces el acceso:
    </p>
    <div style="margin:20px 0;">
      <a href="${safeUrl}" style="display:inline-block;padding:12px 22px;background:#14532D;color:#FFFFFF;text-decoration:none;border-radius:8px;font-size:14px;font-weight:600;">
        Revisar y autorizar solicitud
      </a>
    </div>
    <p style="margin:0;font-size:12px;color:#78716C;line-height:1.5;">
      También puedes aprobar o rechazar esta solicitud desde la sección <strong>Usuarios y permisos</strong> dentro de la plataforma.
    </p>`,
    params.familyName
  );

  const text = `Nueva solicitud de registro en ${params.familyName}:\nNombre: ${params.requesterName}\nCorreo: ${params.requesterEmail}\n\nRevisa y autoriza o rechaza la solicitud aquí:\n${params.reviewUrl}`;

  await sendTransactionalEmail({
    to: params.toAdminEmails,
    subject: `Autorización requerida: ${params.requesterName} solicita acceso a ${params.familyName}`,
    text,
    html,
  });
}

export async function sendAccountDecisionEmail(params: {
  to: string;
  fullName: string;
  familyName: string;
  approved: boolean;
  roleLabel?: string;
  reason?: string;
  appUrl: string;
}): Promise<void> {
  const safeName = escapeHtml(params.fullName);
  const safeUrl = escapeHtml(params.appUrl);

  const bodyHtml = params.approved
    ? `<p style="margin:0 0 14px 0;font-size:14px;line-height:1.6;color:#44403C;">
        Hola <strong>${safeName}</strong>, el administrador ha aprobado tu acceso a <strong>${escapeHtml(params.familyName)}</strong> con el rol de <strong>${escapeHtml(params.roleLabel || 'Editor')}</strong>.
      </p>
      <div style="margin:20px 0;">
        <a href="${safeUrl}" style="display:inline-block;padding:12px 22px;background:#14532D;color:#FFFFFF;text-decoration:none;border-radius:8px;font-size:14px;font-weight:600;">
          Ingresar a la plataforma
        </a>
      </div>`
    : `<p style="margin:0 0 14px 0;font-size:14px;line-height:1.6;color:#44403C;">
        Hola <strong>${safeName}</strong>, tu solicitud de registro en <strong>${escapeHtml(params.familyName)}</strong> no fue aprobada por el administrador.${
          params.reason ? ` Motivo indicado: ${escapeHtml(params.reason)}` : ''
        }
      </p>`;

  const html = renderEmailShell(
    params.approved ? 'Acceso autorizado' : 'Solicitud de registro no aprobada',
    bodyHtml,
    params.familyName
  );

  const text = params.approved
    ? `Hola ${params.fullName}, tu cuenta en ${params.familyName} fue aprobada con rol ${params.roleLabel || 'Editor'}. Ya puedes iniciar sesión en ${params.appUrl}`
    : `Hola ${params.fullName}, tu solicitud de registro en ${params.familyName} no fue aprobada.${params.reason ? ` Motivo: ${params.reason}` : ''}`;

  await sendTransactionalEmail({
    to: params.to,
    subject: params.approved
      ? `Tu acceso a ${params.familyName} fue aprobado`
      : `Actualización de tu solicitud en ${params.familyName}`,
    text,
    html,
  });
}
