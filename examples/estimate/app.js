const get = selector => document.querySelector(selector);
const form = get('#editor'), fields = form.elements, submit = get('[type=submit]');
const rubles = new Intl.NumberFormat('ru-RU', {style:'currency',currency:'RUB',minimumFractionDigits:0});
const money = n => rubles.format(n);
fields.discount.oninput = () => get('#percent').textContent = fields.discount.value + '%';
get('#clear').onclick = () => get('ol').replaceChildren();

function record([name, hours, total]) {
  const row = document.createElement('li');
  for (const [tag, text] of [['span',name],['span',hours+' ч'],['b',money(total)]]) {
    const part = document.createElement(tag);
    part.textContent = text;
    row.append(part);
  }
  const history = get('ol');
  history.prepend(row);
  if (history.children.length > 10) history.lastChild.remove();
}

async function calculate(event) {
  event.preventDefault();
  if (!window.mitq || submit.disabled) return;
  const name = fields.project.value.trim();
  const values = [fields.hours,fields.rate,fields.discount].map(field=>field.valueAsNumber);
  get('#error').textContent = '';
  if (!name) { get('#error').textContent = 'Введите название проекта'; return; }
  submit.disabled = true;
  try {
    const [ok, subtotal, saved, total] = await mitq.call('estimate', name, values);
    if (!ok) throw new Error(subtotal);
    get('#total').textContent = money(total);
    get('#subtotal').textContent = money(subtotal);
    get('#saved').textContent = money(-saved);
    get('#title').textContent = name;
  } catch (error) {
    get('#error').textContent = error.message;
  } finally {
    submit.disabled = false;
  }
}
form.addEventListener('submit',calculate);
function connect() {
  get('#status').textContent = 'MITQ подключён';
  get('#status').classList.add('on');
  mitq.on('calculated',record);
  submit.disabled = false;
  form.requestSubmit();
}
if (window.mitq) connect();
else window.addEventListener('mitq-ready',connect,{once:true});
setTimeout(()=>{
  if (!window.mitq) get('#status').textContent = 'Запустите через mitq main.mtq';
},2500);
