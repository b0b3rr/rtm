document.getElementById("orderForm").addEventListener("submit", function (e) {
  e.preventDefault();

  var contact = document.getElementById("contact").value.trim();
  var message = document.getElementById("formMessage");

  if (contact === "") {
    message.textContent = "Введите телефон или Telegram.";
    return;
  }

  message.textContent = "Заявка отправлена! Мы свяжемся с вами.";
  document.getElementById("orderForm").reset();
});

var faqButtons = document.querySelectorAll(".faq-question");
for (var i = 0; i < faqButtons.length; i++) {
  faqButtons[i].addEventListener("click", function () {
    var item = this.parentNode;
    if (item.classList.contains("open")) {
      item.classList.remove("open");
    } else {
      item.classList.add("open");
    }
  });
}

var scrollTopButton = document.getElementById("scrollTop");

scrollTopButton.addEventListener("click", function () {
  window.scrollTo({
    top: 0,
    behavior: "smooth"
  });
});

const burger = document.getElementById('burger');
const siteNav = document.getElementById('siteNav');

burger.addEventListener('click', () => {
  const isOpen = siteNav.classList.toggle('open');
  burger.classList.toggle('open', isOpen);
  burger.setAttribute('aria-expanded', isOpen);
});


siteNav.querySelectorAll('a').forEach(link => {
  link.addEventListener('click', () => {
    siteNav.classList.remove('open');
    burger.classList.remove('open');
    burger.setAttribute('aria-expanded', 'false');
  });
});