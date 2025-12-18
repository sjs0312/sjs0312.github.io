(function () {
  'use strict';

  var API_BASE = (window.AUTH_API_BASE || '').replace(/\/$/, '');

  function $(sel) {
    return document.querySelector(sel);
  }

  function setMsg(text, type) {
    var el = $('#login-msg');
    if (!el) return;
    el.textContent = text || '';
    el.classList.remove('is-error');
    el.classList.remove('is-success');
    if (type) el.classList.add(type);
  }

  function isChinaMainlandPhone(phone) {
    // 简单校验：11 位，1 开头
    return /^1\d{10}$/.test(phone);
  }

  function postJson(path, body) {
    return fetch(API_BASE + path, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(body || {})
    }).then(function (res) {
      return res.json().catch(function () {
        return { ok: false, message: '响应不是有效 JSON' };
      }).then(function (data) {
        if (!res.ok) {
          var msg = (data && data.message) || ('请求失败(' + res.status + ')');
          throw new Error(msg);
        }
        return data;
      });
    });
  }

  function startCountdown(btn, seconds) {
    var left = seconds;
    btn.disabled = true;
    btn.textContent = left + 's 后可重发';
    var timer = setInterval(function () {
      left -= 1;
      if (left <= 0) {
        clearInterval(timer);
        btn.disabled = false;
        btn.textContent = '发送验证码';
        return;
      }
      btn.textContent = left + 's 后可重发';
    }, 1000);
  }

  // tab 切换
  var tabs = document.querySelectorAll('.login-tab');
  tabs.forEach(function (tab) {
    tab.addEventListener('click', function () {
      tabs.forEach(function (t) {
        t.classList.remove('is-active');
        t.setAttribute('aria-selected', 'false');
      });
      tab.classList.add('is-active');
      tab.setAttribute('aria-selected', 'true');

      var target = tab.getAttribute('data-tab');
      $('#password-form').classList.toggle('is-active', target === 'password');
      $('#sms-form').classList.toggle('is-active', target === 'sms');
      setMsg('');
    });
  });

  // 账号密码登录
  $('#password-form').addEventListener('submit', function (e) {
    e.preventDefault();
    setMsg('登录中...');

    var fd = new FormData(e.target);
    var username = String(fd.get('username') || '').trim();
    var password = String(fd.get('password') || '').trim();

    postJson('/api/auth/login-password', { username: username, password: password })
      .then(function (data) {
        localStorage.setItem('auth_token', data.token || '');
        setMsg('登录成功', 'is-success');
        setTimeout(function () {
          window.location.href = '/';
        }, 600);
      })
      .catch(function (err) {
        setMsg(err.message || '登录失败', 'is-error');
      });
  });

  // 发送短信验证码
  $('#send-code-btn').addEventListener('click', function () {
    setMsg('');
    var btn = this;
    var phone = String(new FormData($('#sms-form')).get('phone') || '').trim();

    if (!isChinaMainlandPhone(phone)) {
      setMsg('请输入正确的 11 位手机号', 'is-error');
      return;
    }

    btn.disabled = true;
    btn.textContent = '发送中...';

    postJson('/api/auth/send-sms', { phone: phone, purpose: 'login' })
      .then(function () {
        setMsg('验证码已发送（如未收到请稍后重试）', 'is-success');
        startCountdown(btn, 60);
      })
      .catch(function (err) {
        btn.disabled = false;
        btn.textContent = '发送验证码';
        setMsg(err.message || '发送失败', 'is-error');
      });
  });

  // 短信验证码登录
  $('#sms-form').addEventListener('submit', function (e) {
    e.preventDefault();
    setMsg('登录中...');

    var fd = new FormData(e.target);
    var phone = String(fd.get('phone') || '').trim();
    var code = String(fd.get('code') || '').trim();

    if (!isChinaMainlandPhone(phone)) {
      setMsg('请输入正确的 11 位手机号', 'is-error');
      return;
    }

    postJson('/api/auth/login-sms', { phone: phone, code: code })
      .then(function (data) {
        localStorage.setItem('auth_token', data.token || '');
        setMsg('登录成功', 'is-success');
        setTimeout(function () {
          window.location.href = '/';
        }, 600);
      })
      .catch(function (err) {
        setMsg(err.message || '登录失败', 'is-error');
      });
  });
})();
