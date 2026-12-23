// Bloqueos atómicos por recurso para proteger compras simultáneas de parcelas,
// transferencias de propiedad y traspasos entre regiones contra condiciones de carrera.

const activeLocks = new Set();

export function withResourceLock(key, fn) {
  if (activeLocks.has(key)) {
    throw new Error('Operación simultánea en curso sobre este recurso, intentá de nuevo');
  }
  activeLocks.add(key);
  try {
    return fn();
  } finally {
    activeLocks.delete(key);
  }
}

export function isResourceLocked(key) {
  return activeLocks.has(key);
}
