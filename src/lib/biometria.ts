import { Capacitor } from "@capacitor/core";
import { BiometryType, NativeBiometric } from "@capgo/capacitor-native-biometric";

// Entrar com Face ID / Touch ID (iOS) ou digital / reconhecimento facial (Android).
// O e-mail e a senha ficam guardados no Keychain (iOS) / Keystore (Android) do aparelho
// e só são lidos depois que a biometria confirma que é o dono do celular.
// Liga e desliga em Configurações (vale só para este aparelho).

const SERVIDOR = "br.com.corridas.estoque";
const CHAVE_EMAIL = "estoque.biometria.email";
const CHAVE_RECUSOU = "estoque.biometria.recusou";
/** marcado ao sair do sistema: o login não abre a biometria sozinho logo depois */
export const SAIU_AGORA = "estoque.saiu";

/** Nome do recurso para mostrar na tela (ex.: "Face ID", "digital"); null = indisponível */
export async function biometriaDisponivel(): Promise<string | null> {
  if (!Capacitor.isNativePlatform()) return null;
  try {
    const r = await NativeBiometric.isAvailable({ useFallback: false });
    if (!r.isAvailable) return null;
    switch (r.biometryType) {
      case BiometryType.FACE_ID: return "Face ID";
      case BiometryType.TOUCH_ID: return "Touch ID";
      case BiometryType.FINGERPRINT: return "digital";
      case BiometryType.FACE_AUTHENTICATION: return "reconhecimento facial";
      case BiometryType.IRIS_AUTHENTICATION: return "íris";
      default: return "biometria";
    }
  } catch {
    return null;
  }
}

/** E-mail que está guardado para entrar com biometria neste aparelho (null = desligado) */
export function emailComBiometria(): string | null {
  return localStorage.getItem(CHAVE_EMAIL);
}

/** Pede a biometria; devolve true se confirmou */
export async function confirmarBiometria(motivo = "Confirme que é você"): Promise<boolean> {
  try {
    await NativeBiometric.verifyIdentity({
      reason: motivo,
      title: "Estoque Corpore Sano",
      subtitle: motivo,
      negativeButtonText: "Cancelar",
      maxAttempts: 3,
    });
    return true;
  } catch {
    return false;
  }
}

export async function salvarBiometria(email: string, senha: string) {
  const e = email.trim().toLowerCase();
  await NativeBiometric.setCredentials({ username: e, password: senha, server: SERVIDOR });
  localStorage.setItem(CHAVE_EMAIL, e);
  localStorage.removeItem(CHAVE_RECUSOU);
}

/** Lê o login guardado depois de confirmar a biometria (null = cancelou ou não tem) */
export async function lerComBiometria(): Promise<{ email: string; password: string } | null> {
  if (!emailComBiometria()) return null;
  if (!(await confirmarBiometria("Entrar no Estoque"))) return null;
  try {
    const c = await NativeBiometric.getCredentials({ server: SERVIDOR });
    return { email: c.username, password: c.password };
  } catch {
    return null;
  }
}

export async function removerBiometria() {
  localStorage.removeItem(CHAVE_EMAIL);
  try {
    await NativeBiometric.deleteCredentials({ server: SERVIDOR });
  } catch {
    /* já não existia */
  }
}

/** A pessoa disse "agora não" para ativar: não pergunta de novo no login (pode ativar em Configurações) */
export const recusouBiometria = () => localStorage.getItem(CHAVE_RECUSOU) === "1";
export const marcarRecusaBiometria = () => localStorage.setItem(CHAVE_RECUSOU, "1");
