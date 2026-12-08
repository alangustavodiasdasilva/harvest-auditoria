export function IconeMarca({ tamanho = 28 }: { tamanho?: number }) {
  return (
    <svg width={tamanho} height={tamanho} viewBox="0 0 30 30" fill="none" stroke="currentColor" strokeWidth="2"
      strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d="M15 26V6M15 11l-5-4M15 11l5-4M15 16l-5-4M15 16l5-4M15 21l-5-4M15 21l5-4" />
    </svg>
  );
}

export function Marca() {
  return (
    <div className="marca">
      <IconeMarca />
      <h1>HARVEST</h1>
      <span className="selo-marca">Auditoria de cargas</span>
    </div>
  );
}
