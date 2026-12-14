// 削除前に確認する。キャンセル時はPOSTを送らない。
document.querySelectorAll('form[data-confirm]').forEach(function(form) {
  form.addEventListener('submit', function(event) {
    if (!window.confirm(form.dataset.confirm)) event.preventDefault();
  });
});
