const BasePage = require('./BasePage');

class RegistrationPage extends BasePage {
  async isLoaded() {
    return (await this.isDisplayed('etName', 5000)) && (await this.isDisplayed('btnSubmitRegister', 4000));
  }

  async register(name, email, password, confirmPassword = password) {
    await this.type('etName', name);
    await this.type('etRegEmail', email);
    await this.type('etRegPassword', password);
    await this.type('etRegConfirmPassword', confirmPassword);
    await this.hideKeyboard();
    await this.tap('btnSubmitRegister');
  }
}

module.exports = RegistrationPage;
