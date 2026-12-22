// До регистрации не обращаемся к пользовательским методам. Повторный запуск
// вернёт существующий профиль для ID, настроенного на сервере.
async function startIntegration() {
  const nav = document.querySelector('.mini-nav');
  const root = document.querySelector('#demo-screen');
  const api = createApi();
  const ready = api('registerUser');
  // Каркас и навигация доступны сразу. Запросы данных дождутся регистрации.
  const app = startMiniApp(document, document.querySelector('#home-template').innerHTML, api, { ready });
  try {
    await ready;
  } catch (issue) {
    app.stop();
    nav.hidden = true;
    const message =
      issue.error?.code === 'configuration_required'
        ? 'Укажите WANNASELL_API_KEY и WANNASELL_USER_ID в файле .env и перезапустите сервер.'
        : 'Не удалось подключиться к API. Проверьте адрес сервера и ключ доступа.';
    root.innerHTML =
      '<div class="surface"><p role="alert"></p><button class="btn primary">Повторить</button></div>';
    root.querySelector('p').textContent = message;
    root.querySelector('button').onclick = startIntegration;
    return;
  }
}

startIntegration();
