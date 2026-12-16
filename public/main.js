//削除前の確認
document.querySelectorAll('form[data-confirm]').forEach(function(form) {
  form.addEventListener('submit', function(event) {
    if (!window.confirm(form.dataset.confirm)) event.preventDefault();
  });
});
