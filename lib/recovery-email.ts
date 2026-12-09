type Environment = Record<string, string | undefined>;

export function recoveryEmailConfigured(env: Environment) {
    return Boolean((env.RESEND_API_KEY && env.RECOVERY_EMAIL_FROM) || (env.EMAIL_ENDPOINT && env.EMAIL_TOKEN));
}

export async function sendRecoveryEmail(env: Environment, email: string, link: string) {
    const useResend = Boolean(env.RESEND_API_KEY && env.RECOVERY_EMAIL_FROM);
    const endpoint = useResend ? 'https://api.resend.com/emails' : env.EMAIL_ENDPOINT!;
    const address = new URL(endpoint);
    const local = ['127.0.0.1', 'localhost', '[::1]'].includes(address.hostname);
    if (address.username || address.password ||
        (address.protocol !== 'https:' && !(env.NODE_ENV !== 'production' && local && address.protocol === 'http:'))) {
        throw new Error('A URL do provedor de e-mail precisa usar HTTPS.');
    }
    const token = useResend ? env.RESEND_API_KEY : env.EMAIL_TOKEN;
    const body = useResend ? {
        from: env.RECOVERY_EMAIL_FROM,
        to: [email],
        subject: 'Redefina sua senha do Extinction1',
        text: 'Abra o link abaixo para redefinir sua senha. Ele expira em 30 minutos.\n\n' + link
            + '\n\nSe você não solicitou a alteração, ignore esta mensagem.',
    } : { email, link };
    const response = await fetch(address, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: 'Bearer ' + token },
        body: JSON.stringify(body),
        signal: AbortSignal.timeout(10000),
        redirect: 'error',
    });
    await response.body?.cancel();
    if (!response.ok) throw new Error('O provedor recusou o envio da mensagem.');
}
