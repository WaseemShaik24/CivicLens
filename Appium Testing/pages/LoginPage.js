const BasePage = require('./BasePage');

class LoginPage extends BasePage {
  async isLoaded() {
    return (await this.isDisplayed('etEmail', 6000)) && (await this.isDisplayed('btnLogin', 4000));
  }

  async login(email, password) {
    await this.type('etEmail', email);
    await this.type('etPassword', password);
    await this.hideKeyboard();
    await this.tap('btnLogin');
  }

  async openRegister() {
    await this.tap('btnRegister');
  }

  async openFixerPortal() {
    await this.tap('btnFixerPortal');
  }

  async openForgotPassword() {
    await this.tap('tvForgotPassword');
  }
}

module.exports = LoginPage;
