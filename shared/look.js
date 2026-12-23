// Apariencia modular del personaje. Lo comparten cliente (modelo, vestuario) y servidor (validación).
// Cada ranura guarda un índice; en la red viaja como un arreglo de enteros en el orden de SLOTS.
export const SLOTS = [
  ['face', 'Rostro', ['Curtido', 'Afilado', 'Suave']],
  ['skin', 'Piel', ['Clara', 'Rosada', 'Trigueña', 'Morena', 'Oscura']],
  ['hair', 'Cabello', ['Melena', 'Trenzas', 'Corto', 'Recogido', 'Calvo']],
  ['hairColor', 'Color de pelo', ['Castaño', 'Rubio', 'Pelirrojo', 'Negro', 'Canoso']],
  ['beard', 'Barba', ['Sin barba', 'Poblada', 'Trenzada', 'Corta', 'Bigote']],
  ['shirt', 'Camisa', ['Túnica larga', 'Camisa de lino', 'Jubón de cuero']],
  ['pants', 'Pantalones', ['Lana', 'Con vendas', 'Cuero']],
  ['boots', 'Botas', ['Con piel', 'Atadas', 'Altas']],
  ['gloves', 'Guantes', ['Sin guantes', 'Cuero', 'Brazales y guantes']],
  ['belt', 'Cinturón', ['Sin cinturón', 'Hebilla', 'Con bolsas', 'Faja']],
  ['cape', 'Capa', ['Sin capa', 'De paño', 'Con piel de lobo']],
  ['armor', 'Armadura', ['Sin armadura', 'Coraza de cuero', 'Cota de malla', 'Escamas de hierro']],
  ['helmet', 'Casco', ['Sin casco', 'Gorro de cuero', 'Nasal de hierro', 'Con antiparras']],
  ['backpack', 'Mochila', ['Sin mochila', 'Morral con manta', 'Armazón de madera']],
  ['sex', 'Género', ['Hombre', 'Mujer']], // se fija al crear el personaje; va al final para no romper datos viejos
];

export const DEFAULT_LOOK = { face: 0, skin: 1, hair: 0, hairColor: 0, beard: 1, shirt: 0, pants: 1, boots: 0, gloves: 0, belt: 2, cape: 0, armor: 0, helmet: 0, backpack: 1, sex: 0 };

// Acepta un objeto o un arreglo (formato de red) y devuelve siempre un objeto válido.
export function sanitizeLook(look) {
  const out = {};
  SLOTS.forEach(([key, , options], i) => {
    const v = Array.isArray(look) ? look[i] : look?.[key];
    out[key] = Number.isInteger(v) && v >= 0 && v < options.length ? v : DEFAULT_LOOK[key];
  });
  if (out.sex === 1) out.beard = 0;
  return out;
}
export const packLook = look => { const l = sanitizeLook(look); return SLOTS.map(([k]) => l[k]); };
