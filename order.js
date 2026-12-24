import { estimate, hasDoors, rangeText } from './pricing.js?v=202612241544';

// Заявка без сервера: собираем текст, клиент отправляет его сам в чат с продавцом.
export const PAYMENTS = {
  cash: 'Наличными',
  transfer: 'Переводом',
  ip: 'Переводом на ИП',
};

export const ZONES = { spb: 'В СПб', out: 'За КАД' };
export const LIFTS = { none: 'Нет лифта', passenger: 'Пассажирский', freight: 'Грузовой', house: 'Частный дом' };
export const OLD_DOORS = { no: 'Нет', metal: 'Металлическая', wood: 'Деревянная' };
export const TIMINGS = ['Как можно скорее', 'В течение 2 недель', 'В течение месяца', 'Пока выбираю'];

const clean = (value, max) => String(value ?? '').replace(/\s+/g, ' ').trim().slice(0, max);
const money = (value) => `${value.toLocaleString('ru-RU').replace(/\s/g, ' ')} ₽`;

// 10 цифр номера без +7. Лишние 8 или 7 в начале (привычка или автозаполнение) отбрасываем.
export function phoneDigits(value) {
  let digits = String(value ?? '').replace(/\D/g, '');
  if (digits.length > 10 && /^[78]/.test(digits)) digits = digits.slice(1);
  return digits.slice(0, 10);
}

export function normalizePhone(value) {
  const raw = String(value ?? '').replace(/\D/g, '');
  if (raw.length !== 10 && !(raw.length === 11 && /^[78]/.test(raw))) return null;
  return `+7${phoneDigits(raw)}`;
}

// Маска для поля ввода после неизменяемого «+7»: (911) 000-00-00.
export function maskPhone(value) {
  const d = phoneDigits(value);
  if (!d) return '';
  let out = `(${d.slice(0, 3)}`;
  if (d.length > 3) out += `) ${d.slice(3, 6)}`;
  if (d.length > 6) out += `-${d.slice(6, 8)}`;
  if (d.length > 8) out += `-${d.slice(8, 10)}`;
  return out;
}

// Телефон в сообщении: +7 911 000-00-00.
export function formatPhone(value) {
  const phone = normalizePhone(value);
  if (!phone) return '';
  const d = phone.slice(2);
  return `+7 ${d.slice(0, 3)} ${d.slice(3, 6)}-${d.slice(6, 8)}-${d.slice(8)}`;
}

const PHONE_PROBLEM = 'Введите номер полностью: 10 цифр после +7';

// Шаги оформления: для фурнитуры условия монтажа не спрашиваем.
export const STEP_TITLES = { install: 'Условия монтажа', timing: 'Сроки и замер', contacts: 'Контакты', finish: 'Подтверждение' };

export function orderSteps(doors) {
  return doors ? ['install', 'timing', 'contacts', 'finish'] : ['contacts', 'finish'];
}

export function stepProblem(step, form) {
  if (step === 'install') {
    if (!ZONES[form.zone]) return 'Укажите, где установка: в СПб или за КАД';
    if (!LIFTS[form.lift]) return 'Укажите, есть ли лифт';
    if (form.lift !== 'house' && !(Number.parseInt(form.floor, 10) >= 1)) return 'Укажите этаж';
    if (!OLD_DOORS[form.old]) return 'Укажите, нужно ли снять старую дверь';
  }
  if (step === 'timing') {
    if (!form.when) return 'Укажите, когда планируете монтаж';
    if (!form.measured) return 'Выберите вариант замера';
  }
  if (step === 'contacts') {
    if (!clean(form.name, 80)) return 'Укажите имя';
    if (!normalizePhone(form.phone)) return PHONE_PROBLEM;
    if (!clean(form.address, 200)) return 'Укажите адрес или ЖК';
  }
  if (step === 'finish') {
    if (!PAYMENTS[form.payment]) return 'Выберите способ оплаты';
    if (!form.consent) return 'Нужно согласие на обработку данных';
  }
  return null;
}

export function validateOrder(form, lines, findItem) {
  if (!lines.length) return 'Корзина пуста';
  for (const step of orderSteps(hasDoors(lines, findItem))) {
    const problem = stepProblem(step, form);
    if (problem) return problem;
  }
  return null;
}

function lineText(line, item, index) {
  const price = line.custom ? null : (line.price ?? item.price);
  const size = line.size && `${line.size.replace('x', '×')}${line.custom ? ' (заказной)' : ''}`;
  const head = [item.name, line.color, size, line.side?.toLowerCase(), `${line.qty} шт.`].filter(Boolean).join(' · ');
  const rows = [`${index + 1}. ${head} — ${price ? money(price * line.qty) : 'цена по запросу'}`];
  const extra = [];
  if (line.stock !== undefined && line.stock !== null) extra.push(line.stock > 0 ? `На складе: ${line.stock} шт.` : 'Под заказ');
  if (line.sku) extra.push(`Артикул ${line.sku}`);
  if (line.note) extra.push(clean(line.note, 200));
  if (extra.length) rows.push(`    ${extra.join(' · ')}`);
  return rows;
}

// Откуда пришёл клиент: служебная строка в самом конце сообщения.
// Файл в предзаполненный текст не приложить: строка напоминает клиенту прислать фото следом.
export const PHOTO_PROMISE = '📷 Фото проёма пришлю следующим сообщением';

export function sourceText(source) {
  const label = clean(source, 64);
  if (!label) return '';
  if (label === 'bot') return '— Откуда: Telegram-бот';
  if (label === 'share') return '— Откуда: ссылка на дверь от знакомого';
  return `— Откуда: реклама, метка ${label}`;
}

export function orderText(form, lines, findItem) {
  const doors = hasDoors(lines, findItem);
  const sum = estimate(lines, form, findItem);
  const items = lines.map((line) => findItem(line.id));
  const onlyHardware = items.every((item) => item.kind !== 'door');
  const title = onlyHardware ? '🔩 Фурнитура' : items.length > 1 ? '🚪 Заказ' : '🚪 Дверь';
  const out = ['Здравствуйте! Хочу заказать продукт с вашего сайта.', '', title];
  lines.forEach((line, i) => out.push(...lineText(line, items[i], i)));
  out.push('', '💰 Сумма', `Товар: ${money(sum.goods)}${sum.unpriced ? ' + позиции по запросу' : ''}`);
  if (doors) {
    out.push(`Монтаж и услуги: ${rangeText(sum.services)}${sum.kmUnknown ? ' + км за КАД' : ''}${sum.interiorInstall ? ' + монтаж межкомнатных вручную' : ''}`);
    out.push(`Всего примерно: ${rangeText(sum.total)}`);
  }
  out.push('', '👤 Контакты', clean(form.name, 80), formatPhone(form.phone), clean(form.address, 200));
  if (doors) {
    const km = form.zone === 'out' && Number.parseInt(form.km, 10) > 0 ? `, ${Number.parseInt(form.km, 10)} км` : '';
    const floor = form.lift === 'house' ? '' : `, этаж ${Number.parseInt(form.floor, 10)}`;
    const disposal = form.old !== 'no' && form.disposal ? ', с утилизацией' : '';
    out.push('', '🔧 Монтаж', `Район: ${ZONES[form.zone]}${km}`, `Лифт: ${LIFTS[form.lift]}${floor}`, `Старая дверь: ${OLD_DOORS[form.old]}${disposal}`, `Когда: ${form.when}`, `Замер: ${form.measured}`);
    if (form.opening) out.push(`Проём: ${form.opening}`);
  }
  out.push('', '💳 Оплата', doors ? `${PAYMENTS[form.payment]} после монтажа` : PAYMENTS[form.payment]);
  if (clean(form.comment, 300)) out.push('', '💬 Комментарий', clean(form.comment, 300));
  if (sourceText(form.source)) out.push('', sourceText(form.source));
  if (doors) out.push('', PHOTO_PROMISE);
  return out.join('\n');
}

export function chatLink({ telegram }, text) {
  return `https://t.me/${telegram}?text=${encodeURIComponent(text)}`;
}

export const PURPOSES = ['Квартира', 'Дом, улица', 'Офис, техническая'];
export const CLIENT_TYPES = ['Застройщик, подрядчик', 'УК, ТСЖ', 'Магазин, дилер', 'Другое'];

export function validateRequest(kind, form) {
  if (!clean(form.name, 80)) return 'Укажите имя';
  if (!normalizePhone(form.phone)) return PHONE_PROBLEM;
  if (kind === 'custom') {
    if (!form.purpose) return 'Укажите, куда нужна дверь';
    if (!(Number.parseInt(form.width, 10) >= 500 && Number.parseInt(form.height, 10) >= 1500)) return 'Укажите ширину и высоту в миллиметрах, например 900 и 2100';
  } else {
    if (!form.client) return 'Укажите, кто вы';
    if (!clean(form.object, 200)) return 'Укажите объект или город';
    if (!(Number.parseInt(form.qty, 10) >= 2)) return 'Укажите количество дверей';
    if (!form.when) return 'Укажите сроки';
  }
  if (!form.consent) return 'Нужно согласие на обработку данных';
  return null;
}

export function requestText(kind, form) {
  const out = [kind === 'custom' ? 'Здравствуйте! Нужна дверь на заказ.' : 'Здравствуйте! Интересует оптовая закупка дверей.', ''];
  if (kind === 'custom') {
    out.push(`Куда: ${form.purpose}`);
    out.push(`Размер: ${Number.parseInt(form.width, 10)}×${Number.parseInt(form.height, 10)} мм`);
    out.push(`Количество: ${Math.max(Number.parseInt(form.qty, 10) || 1, 1)}`);
    if (clean(form.wishes, 300)) out.push(`Пожелания: ${clean(form.wishes, 300)}`);
    if (clean(form.address, 200)) out.push(`Адрес: ${clean(form.address, 200)}`);
  } else {
    out.push(`Клиент: ${form.client}`);
    if (clean(form.company, 100)) out.push(`Компания: ${clean(form.company, 100)}`);
    out.push(`Объект: ${clean(form.object, 200)}`);
    out.push(`Количество: ${Number.parseInt(form.qty, 10)}`);
    if (clean(form.wishes, 300)) out.push(`Какие двери: ${clean(form.wishes, 300)}`);
    out.push(`Сроки: ${form.when}`);
  }
  out.push('', '👤 Контакты', clean(form.name, 80), formatPhone(form.phone));
  if (sourceText(form.source)) out.push('', sourceText(form.source));
  if (kind === 'custom') out.push('', PHOTO_PROMISE);
  return out.join('\n');
}
