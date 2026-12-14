/// <reference types="vite/client" />
/// <reference types="vite-plugin-pwa/client" />

interface ImportMetaEnv {
  readonly VITE_API_URL?: string
  readonly VITE_SOCKET_URL?: string
  /** The assistant service (chatbot-services), not the StudentHub API. */
  readonly VITE_CHAT_URL?: string
  /**
   * Web Push applicationServerKey: the backend's VAPID_PUBLIC_KEY, base64url.
   * Public by design. Unset hides the push control as unavailable.
   */
  readonly VITE_VAPID_PUBLIC_KEY?: string
}
