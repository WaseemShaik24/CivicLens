const BasePage = require('./BasePage');

class ProfilePage extends BasePage {
  async isLoaded() {
    return (await this.isDisplayed('tvProfileEmail', 5000)) || (await this.isDisplayed('etProfName', 4000));
  }

  async setServerUrl(url) {
    await this.scrollTo('etServerUrl');
    await this.type('etServerUrl', url);
    await this.hideKeyboard();
    await this.tap('btnSaveServerUrl');
  }

  async updateProfile({ name, phone, ward, bio }) {
    if (name !== undefined) await this.type('etProfName', name);
    if (phone !== undefined) await this.type('etProfPhone', phone);
    if (ward !== undefined) await this.type('etProfWard', ward);
    if (bio !== undefined) await this.type('etProfBio', bio);
    await this.hideKeyboard();
    await this.scrollTo('btnSaveProfile');
    await this.tap('btnSaveProfile');
  }

  async changePassword(curPass, newPass) {
    await this.scrollTo('etProfCurPass');
    await this.type('etProfCurPass', curPass);
    await this.type('etProfNewPass', newPass);
    await this.hideKeyboard();
    await this.tap('btnChangePassword');
  }

  async signOut() {
    // Scroll past btnCitizenSignOut to btnDeleteCitizenAccount so Sign Out sits cleanly above the bottom nav bar.
    await this.scrollTo('btnDeleteCitizenAccount').catch(() => {});
    await this.driver.pause(300);
    if (!(await this.isDisplayed('btnCitizenSignOut', 2000))) {
      await this.scrollTo('btnCitizenSignOut');
    }
    await this.tap('btnCitizenSignOut');
    await this.driver.pause(600);
    const act = await this.currentActivity().catch(() => '');
    if (act.includes('MainActivity') && (await this.isDisplayed('btnCitizenSignOut', 1000))) {
      await this.tap('btnCitizenSignOut');
      await this.driver.pause(600);
    }
    try {
      const okBtn = await this.driver.$('id=android:id/button1');
      if (await okBtn.isDisplayed()) await okBtn.click();
    } catch {}
  }
}

module.exports = ProfilePage;
