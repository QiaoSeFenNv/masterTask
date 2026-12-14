/**
 * 小游戏侧的接口层:和原小程序端 utils/request.js 行为一致。
 * 走 wx.request / wx.login,登录拿 JWT,401 静默重登一次。
 */

const env = require("./env.js");
const config = require("./config.js");

const TOKEN_KEY = "roles_token";
// 服务端地址见 game/js/config.js（开发版走本地，体验版/正式版走 PROD_BASE_URL）。

let token = null;
let loginPromise = null;

function wx() {
  return env.getWx();
}

function baseUrl() {
  return config.baseUrl();
}

function getToken() {
  if (token !== null) return token;
  try {
    token = wx().getStorageSync(TOKEN_KEY) || "";
  } catch (e) {
    token = "";
  }
  return token;
}

function saveToken(next) {
  token = next || "";
  try {
    if (token) wx().setStorageSync(TOKEN_KEY, token);
    else wx().removeStorageSync(TOKEN_KEY);
  } catch (e) {
    /* 存储不可用不影响本次会话 */
  }
}

function rawRequest(method, path, data, authToken) {
  return new Promise((resolve, reject) => {
    const header = { "content-type": "application/json" };
    if (authToken) header.Authorization = "Bearer " + authToken;

    wx().request({
      url: baseUrl() + path,
      method,
      data: data || {},
      header,
      success(res) {
        const status = res && res.statusCode;
        const body = (res && typeof res.data === "object" && res.data) || {};
        if (status === 200 && body.ok) resolve(body.data);
        else
          reject({
            status: status,
            code: body.error && body.error.code,
            message: (body.error && body.error.message) || "请求失败",
          });
      },
      fail(err) {
        reject({ status: 0, code: "NETWORK", message: (err && err.errMsg) || "网络异常" });
      },
    });
  });
}

function wxLoginCode() {
  return new Promise((resolve, reject) => {
    wx().login({
      success(r) {
        if (r && r.code) resolve(r.code);
        else reject({ status: 0, code: "NO_CODE", message: "wx.login 未返回 code" });
      },
      fail(err) {
        reject({
          status: 0,
          code: "LOGIN_FAIL",
          message: (err && (err.errMsg || err.message)) || "微信登录失败",
        });
      },
    });
  });
}

function login() {
  if (loginPromise) return loginPromise;
  loginPromise = wxLoginCode()
    .then((code) => rawRequest("POST", "/api/auth/login", { code }, ""))
    .then((data) => {
      if (!data || !data.token) {
        throw { status: 0, code: "NO_TOKEN", message: "登录未返回令牌" };
      }
      saveToken(data.token);
      return data.token;
    })
    .then(
      (v) => {
        loginPromise = null;
        return v;
      },
      (e) => {
        loginPromise = null;
        throw e;
      },
    );
  return loginPromise;
}

function request(method, path, data) {
  const existing = getToken();
  const start = existing ? Promise.resolve(existing) : login();
  let usedToken = "";
  return start
    .then((current) => {
      usedToken = current;
      return rawRequest(method, path, data, current);
    })
    .catch((err) => {
      if (err && err.status === 401) {
        const latest = getToken();
        let relogin;
        if (latest && latest !== usedToken) {
          relogin = Promise.resolve(latest);
        } else {
          if (latest === usedToken) saveToken("");
          relogin = login();
        }
        return relogin.then((fresh) => rawRequest(method, path, data, fresh));
      }
      throw err;
    });
}

module.exports = {
  baseUrl,
  get: (path) => request("GET", path),
  post: (path, data) => request("POST", path, data),
  patch: (path, data) => request("PATCH", path, data),
};
