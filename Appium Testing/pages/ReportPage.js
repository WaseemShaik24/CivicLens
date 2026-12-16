const BasePage = require('./BasePage');

class ReportPage extends BasePage {
  async isLoaded() {
    return (await this.isDisplayed('etReportTitle', 5000)) && (await this.isDisplayed('btnSubmitReport', 4000));
  }

  async selectCategoryChip(chipId) {
    await this.tap(chipId);
  }

  async fillReport({ title, description, category, severity, department }) {
    if (category) await this.type('etCategory', category);
    if (severity) await this.type('etSeverity', severity);
    if (title !== undefined) await this.type('etReportTitle', title);
    if (description !== undefined) await this.type('etDescription', description);
    if (department) await this.type('etDepartment', department);
    await this.hideKeyboard();
  }

  async submit() {
    await this.scrollTo('btnSubmitReport');
    await this.tap('btnSubmitReport');
  }
}

module.exports = ReportPage;
