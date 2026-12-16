const BasePage = require('./BasePage');

class AuthPage extends BasePage {
  async openLanding() { await this.open('/index.html'); }
  async openLogin() { await this.open('/login.html'); }
  async openRegister() { await this.open('/register.html'); }

  async login(email, password) {
    await this.type('#loginEmail', email);
    await this.type('#loginPassword', password);
    await this.click('#citizenLoginForm button[type="submit"]');
  }

  async register(name, email, password) {
    await this.type('#regName', name);
    await this.type('#regEmail', email);
    await this.type('#regPassword', password);
    await this.click('form button[type="submit"]');
  }

  async getAlertText() {
    await this.waitVisible('#authAlert');
    return this.textOf('#authAlert');
  }
}

module.exports = AuthPage;
