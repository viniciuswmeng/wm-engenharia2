// Ponte com o app do Windows para a NFS-e (só existe dentro do app).
export const nfseApp = () => (typeof window !== "undefined" && window.wmDesktop && window.wmDesktop.nfse) || null;
