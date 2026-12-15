// Ссылка на модель, избранное, «Вы смотрели» и сравнение. Без DOM: всё проверяется тестами.

export const BOT_APP_URL = 'https://t.me/olympiandoorsbot/catalog';
const ITEM_PREFIX = 'i_';
export const FAVORITES_MAX = 60;
export const SEEN_MAX = 8;
export const COMPARE_MAX = 3;

// Telegram пропускает в startapp только латиницу, цифры, «_» и «-», до 64 знаков.
export function shareLink(id) {
  return `${BOT_APP_URL}?startapp=${ITEM_PREFIX}${id}`;
}

export function itemFromStartParam(param) {
  const match = /^i_([A-Za-z0-9-]{1,60})$/.exec(param ?? '');
  return match ? match[1] : null;
}

export function shareUrl(link, text) {
  return `https://t.me/share/url?url=${encodeURIComponent(link)}&text=${encodeURIComponent(text)}`;
}

export function shareMessage(item) {
  return `${item.name}: дверь в магазине ОЛИМПИЕЦ. Монтаж в СПб и ЛО, оплата после монтажа.`;
}

export function toggleId(list, id, max = FAVORITES_MAX) {
  return list.includes(id) ? list.filter((x) => x !== id) : [id, ...list].slice(0, max);
}

export function pushRecent(list, id, max = SEEN_MAX) {
  return [id, ...list.filter((x) => x !== id)].slice(0, max);
}

// Четвёртую дверь в сравнение не берём: на 375 px три колонки уже на пределе.
export function toggleCompare(list, id, max = COMPARE_MAX) {
  if (list.includes(id)) return { list: list.filter((x) => x !== id), full: false };
  if (list.length >= max) return { list, full: true };
  return { list: [...list, id], full: false };
}

// Список из облака Telegram: битое значение не должно ломать избранное на телефоне.
export function parseIds(value, max = FAVORITES_MAX) {
  try {
    const list = JSON.parse(value);
    return Array.isArray(list) ? list.filter((id) => typeof id === 'string' && /^[A-Za-z0-9_-]{1,60}$/.test(id)).slice(0, max) : null;
  } catch {
    return null;
  }
}

const spec = (item, keys) => {
  const map = new Map(item.specs.map(([key, value]) => [key.trim().toLowerCase(), String(value).trim()]));
  for (const key of keys) {
    const value = map.get(key.toLowerCase());
    if (value) return value;
  }
  return '';
};

// В прайсе отделка часто одной строкой: «снаружи / внутри». Без «/» обе стороны одинаковые.
export function finishSides(item) {
  const outside = spec(item, ['Отделка снаружи', 'Внешняя отделка']);
  const inside = spec(item, ['Отделка внутри', 'Внутренняя отделка']);
  if (outside || inside) return [outside, inside];
  const both = spec(item, ['Отделка', 'Покрытие']);
  if (!both) return ['', ''];
  const slash = both.indexOf(' / ');
  // «Окраска наружного и внутреннего листа…: Медный антик» — в таблице хватит цвета.
  if (slash < 0) {
    const color = both.includes(': ') ? both.slice(both.lastIndexOf(': ') + 2).trim() : both;
    return [color, color];
  }
  return [both.slice(0, slash).trim(), both.slice(slash + 3).trim()];
}

export function locksOf(item) {
  const main = spec(item, ['Замки', 'Замковая система', 'Основной замок']);
  const extra = spec(item, ['Дополнительный замок']);
  return [main, extra].filter(Boolean).join('; ');
}

export function stockWord(item) {
  if (!item.stockKnown) return 'Под заказ';
  return item.stockTotal > 0 ? 'Есть' : 'Под заказ';
}

const priceFrom = (item) => (item.price ? `от ${item.price.toLocaleString('ru-RU')} ₽` : 'По запросу');

export function compareRows(items) {
  const doors = items.some((item) => item.kind === 'door');
  const rows = [
    ['Цена', priceFrom],
    ['Наличие', stockWord],
    ...(doors ? [['Терморазрыв', (item) => (item.kind === 'door' ? (item.attrs.thermo ? 'Есть' : 'Нет') : '')]] : []),
    ['Толщина металла', (item) => spec(item, ['Толщина металла', 'Толщина металлического листа', 'Металл на коробе/полотне мм'])],
    ['Утеплитель', (item) => spec(item, ['Заполнение полотна', 'Наполнение', 'Заполнение'])],
    ['Замки', locksOf],
    ['Отделка снаружи', (item) => finishSides(item)[0]],
    ['Отделка внутри', (item) => finishSides(item)[1]],
  ];
  return rows
    .map(([label, read]) => ({ label, values: items.map((item) => read(item) || '—') }))
    .filter((row) => row.values.some((value) => value !== '—'));
}
