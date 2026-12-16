const BasePage = require('./BasePage');

class FixerPage extends BasePage {
  async isAuthLoaded() {
    return (await this.isDisplayed('etFixerLoginEmail', 5000)) && (await this.isDisplayed('btnFixerLogin', 4000));
  }

  async login(email, password) {
    await this.type('etFixerLoginEmail', email);
    await this.type('etFixerLoginPass', password);
    await this.hideKeyboard();
    await this.tap('btnFixerLogin');
  }

  async switchToRegisterMode() {
    await this.tap('btnModeFixerReg');
  }

  async isWorkspaceLoaded() {
    return await this.isDisplayed('layoutFixerWorkspace', 6000);
  }
}

module.exports = FixerPage;
