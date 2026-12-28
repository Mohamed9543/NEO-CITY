// Pointer handlers for an instanced mesh. A drag that ends on an object is a camera move, not a click.
export function picker(kind, codeAt, onPick, onHover) {
  if (!onPick) return { raycast: () => null };
  return {
    onClick: (e) => { if (e.delta > 5) return; const code = codeAt(e.instanceId); if (!code) return; e.stopPropagation(); onPick({ kind, code }); },
    onPointerMove: (e) => { const code = codeAt(e.instanceId); if (e.buttons || !code) return; e.stopPropagation(); onHover({ kind, code }, e.nativeEvent); },
    onPointerOut: () => onHover(null),
  };
}
