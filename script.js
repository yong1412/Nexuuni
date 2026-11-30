const navToggle = document.querySelector(".nav-toggle");
const navMenu = document.querySelector(".nav-menu");
const navbar = document.querySelector(".navbar");
const backToTop = document.querySelector(".back-to-top");
const toast = document.querySelector("#toast");
const currentPage = window.location.pathname.split("/").pop() || "index.html";

navToggle?.addEventListener("click", () => {
  const open = navToggle.classList.toggle("open");
  navMenu.classList.toggle("open", open);
  navToggle.setAttribute("aria-expanded", String(open));
});

document.querySelectorAll(".nav-menu a").forEach(link => {
  link.addEventListener("click", () => {
    navToggle?.classList.remove("open");
    navMenu?.classList.remove("open");
    navToggle?.setAttribute("aria-expanded", "false");
  });
});

function updateActiveNavigation() {
  document.querySelectorAll(".nav-link").forEach(link => {
    const active = currentPage === "index.html"
      ? link.getAttribute("href") === `index.html${window.location.hash || "#home"}`
      : link.dataset.page === currentPage;
    link.classList.toggle("active", active);
  });
}
updateActiveNavigation();

window.addEventListener("scroll", () => {
  const shouldStick = window.scrollY > 38;
  navbar?.classList.toggle("sticky", shouldStick);
  backToTop?.classList.toggle("visible", window.scrollY > 500);

  if (currentPage === "index.html") {
    const sections = [...document.querySelectorAll("main section[id]")];
    let current = "home";
    sections.forEach(section => {
      if (window.scrollY >= section.offsetTop - 140) current = section.id;
    });
    document.querySelectorAll(".nav-link").forEach(link => {
      if (link.getAttribute("href")?.startsWith("index.html#")) {
        link.classList.toggle("active", link.getAttribute("href") === `index.html#${current}`);
      }
    });
  }
});

backToTop?.addEventListener("click", () => window.scrollTo({ top: 0, behavior: "smooth" }));

if ("IntersectionObserver" in window) {
  const revealObserver = new IntersectionObserver(entries => {
    entries.forEach(entry => {
      if (entry.isIntersecting) {
        entry.target.classList.add("visible");
        revealObserver.unobserve(entry.target);
      }
    });
  }, { threshold: 0.12 });
  document.querySelectorAll(".reveal").forEach(element => revealObserver.observe(element));
} else {
  document.querySelectorAll(".reveal").forEach(element => element.classList.add("visible"));
}

const programmeData = {
  cs: {
    title: "Bachelor of Computer Science (Artificial Intelligence)",
    description: "A three-year demonstration programme in the Faculty of Computing & Information Technology, combining software engineering with artificial intelligence and responsible data practice.",
    areas: ["Artificial Intelligence", "Machine Learning", "Software Development", "Data Science"]
  },
  mechatronics: {
    title: "Bachelor of Engineering (Mechatronics)",
    description: "A four-year demonstration programme in the Faculty of Engineering, integrating mechanics, electronics, robotics and modern control systems.",
    areas: ["Robotics", "Automation", "Electronics", "Internet of Things (IoT)"]
  },
  math: {
    title: "Bachelor of Science (Applied Mathematics)",
    description: "A three-year demonstration programme in the Faculty of Mathematics & Applied Sciences, preparing students to turn mathematical theory into practical insight.",
    areas: ["Statistics", "Computational Mathematics", "Mathematical Modelling", "Scientific Computing"]
  }
};

const programmeDetails = document.querySelector("#programmeDetails");
document.querySelectorAll(".programme-toggle").forEach(button => {
  button.addEventListener("click", () => {
    const programme = programmeData[button.dataset.programme];
    document.querySelector("#detailTitle").textContent = programme.title;
    document.querySelector("#detailDescription").textContent = programme.description;
    document.querySelector("#detailAreas").innerHTML = programme.areas.map(area => `<span>${area}</span>`).join("");
    programmeDetails.hidden = false;
    document.querySelectorAll(".programme-toggle").forEach(item => item.setAttribute("aria-expanded", "false"));
    button.setAttribute("aria-expanded", "true");
    programmeDetails.scrollIntoView({ behavior: "smooth", block: "nearest" });
  });
});
document.querySelector(".details-close")?.addEventListener("click", () => {
  programmeDetails.hidden = true;
  document.querySelectorAll(".programme-toggle").forEach(item => item.setAttribute("aria-expanded", "false"));
});

function showToast(message) {
  toast.textContent = message;
  toast.classList.add("visible");
  window.clearTimeout(showToast.timer);
  showToast.timer = window.setTimeout(() => toast.classList.remove("visible"), 4200);
}

function validateForm(form) {
  let valid = true;
  form.querySelectorAll("[required]").forEach(field => {
    const fieldValid = field.value.trim() !== "" && (field.type !== "email" || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(field.value));
    field.classList.toggle("invalid", !fieldValid);
    field.setAttribute("aria-invalid", String(!fieldValid));
    if (!fieldValid) valid = false;
  });
  return valid;
}

document.querySelector("#applicationForm")?.addEventListener("submit", event => {
  event.preventDefault();
  const form = event.currentTarget;
  const status = document.querySelector("#applicationStatus");
  if (!validateForm(form)) {
    status.textContent = "Please complete all required fields with valid information.";
    status.style.color = "#dc2626";
    return;
  }
  status.textContent = "Demonstration submission successful. No data has been sent or stored.";
  status.style.color = "#15803d";
  showToast("Demonstration enquiry recorded locally for this page only.");
  form.reset();
  form.querySelectorAll(".invalid").forEach(field => {
    field.classList.remove("invalid");
    field.removeAttribute("aria-invalid");
  });
});

document.querySelector("#contactForm")?.addEventListener("submit", event => {
  event.preventDefault();
  const form = event.currentTarget;
  const status = document.querySelector("#contactStatus");
  if (!validateForm(form)) {
    status.textContent = "Please complete all required fields.";
    status.style.color = "#dc2626";
    return;
  }
  status.textContent = "Thank you. This is a demonstration message and was not transmitted.";
  status.style.color = "#15803d";
  showToast("Demonstration message complete.");
  form.reset();
});

document.querySelectorAll(".news-read").forEach(button => {
  button.addEventListener("click", () => showToast(`${button.dataset.title} — this is a fictional demonstration announcement.`));
});

const translations = {
  en: {
    home: "Home", about: "About Us", academics: "Academics", admissions: "Admissions", research: "Research", campus: "Campus Life", news: "News & Events", contact: "Contact",
    heroTitle: "Empowering Minds. Engineering Tomorrow.", heroLead: "Discover a new generation of education where technology, innovation and knowledge come together.", explore: "Explore Programmes"
  },
  ms: {
    home: "Laman Utama", about: "Tentang Kami", academics: "Akademik", admissions: "Kemasukan", research: "Penyelidikan", campus: "Kehidupan Kampus", news: "Berita & Acara", contact: "Hubungi",
    heroTitle: "Memperkasa Minda. Membentuk Masa Depan.", heroLead: "Temui generasi baharu pendidikan yang menyatukan teknologi, inovasi dan ilmu.", explore: "Teroka Program"
  },
  zh: {
    home: "首页", about: "关于我们", academics: "学术", admissions: "招生", research: "研究", campus: "校园生活", news: "新闻与活动", contact: "联系",
    heroTitle: "启迪思想。引领未来。", heroLead: "探索科技、创新与知识融为一体的新一代教育。", explore: "浏览课程"
  }
};

document.querySelector("#languageSelector")?.addEventListener("change", event => {
  const content = translations[event.target.value];
  Object.entries(content).forEach(([key, text]) => {
    document.querySelectorAll(`[data-i18n="${key}"]`).forEach(element => {
      if (key === "heroTitle") element.innerHTML = text.replace(".", ".<br>");
      else element.textContent = text;
    });
  });
  document.documentElement.lang = event.target.value;
  showToast("Website language interface updated.");
});

const heroImage = document.querySelector(".hero-image");
const sliderDots = [...document.querySelectorAll(".slider-dot")];
if (heroImage && sliderDots.length) {
  const slides = [
    { src: "assets/images/campus-hero.jpeg", alt: "Illustrative view of the Nexu University campus" },
    { src: "assets/images/campus-hero2.jpeg", alt: "Illustrative Nexu University campus at sunset" },
    { src: "assets/images/student-life.png", alt: "Illustrative students collaborating on campus" },
    { src: "assets/images/research-lab.jpeg", alt: "Illustrative Nexu University research laboratory" },
    { src: "assets/images/university-library.jpeg", alt: "Illustrative Nexu University library" }
  ];
  const pauseButton = document.querySelector(".slider-pause");
  let activeSlide = 0;
  let paused = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  let slideTimer;

  function showSlide(index) {
    activeSlide = (index + slides.length) % slides.length;
    heroImage.classList.add("is-changing");
    window.setTimeout(() => {
      heroImage.src = slides[activeSlide].src;
      heroImage.alt = slides[activeSlide].alt;
      heroImage.classList.remove("is-changing");
    }, 350);
    sliderDots.forEach((dot, dotIndex) => {
      dot.classList.toggle("active", dotIndex === activeSlide);
      dot.setAttribute("aria-current", String(dotIndex === activeSlide));
    });
  }

  function resetSlideTimer() {
    window.clearInterval(slideTimer);
    if (!paused) slideTimer = window.setInterval(() => showSlide(activeSlide + 1), 5500);
  }

  document.querySelectorAll("[data-slide-step]").forEach(button => {
    button.addEventListener("click", () => {
      showSlide(activeSlide + Number(button.dataset.slideStep));
      resetSlideTimer();
    });
  });
  sliderDots.forEach(dot => {
    dot.addEventListener("click", () => {
      showSlide(Number(dot.dataset.slideTo));
      resetSlideTimer();
    });
  });
  pauseButton?.addEventListener("click", () => {
    paused = !paused;
    pauseButton.setAttribute("aria-pressed", String(paused));
    pauseButton.textContent = paused ? "Play slides" : "Pause slides";
    resetSlideTimer();
  });
  resetSlideTimer();
}

document.querySelectorAll(".filter-button").forEach(button => {
  button.addEventListener("click", () => {
    const filter = button.dataset.filter;
    document.querySelectorAll(".filter-button").forEach(item => item.classList.toggle("active", item === button));
    document.querySelectorAll(".news-card[data-category]").forEach(card => {
      card.hidden = filter !== "all" && card.dataset.category !== filter;
    });
  });
});

document.querySelector("#intranetLoginButton")?.addEventListener("click", () => {
  const idField = document.querySelector("#intranetId");
  const passwordField = document.querySelector("#intranetPassword");
  const status = document.querySelector("#intranetLoginStatus");

  if (!idField.value.trim() || !passwordField.value) {
    status.textContent = "Enter an ID and password to preview this demonstration form.";
    status.style.color = "#b45309";
    return;
  }

  passwordField.value = "";
  status.textContent = "Demo only: no authentication service is connected. Your ID and password were not sent or verified.";
  status.style.color = "#b45309";
});
