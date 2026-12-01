/* eslint-disable */
// PurchaseBillSelect — converted 1:1 from the YarnFlow design (PurchaseBillSelect.dc.html).
// Markup, styles, sample data and behaviour are identical to the design.
import { Fragment } from 'react';
import { DCLogic, useTheme } from '@/dc/runtime';
import BillEntry from '@/components/BillEntry/BillEntry';



/* ----- screen logic (same as the design) ----- */
/** Purchase bill · new: the old software's bill form — see BillEntry. */
class Component extends DCLogic {
  renderVals() { return { theme: this.props.theme ?? 'dark' }; }
}

/* ----- view ----- */
class PurchaseBillSelectView extends Component {
  render() {
    const v = this.renderVals() || {};
    return (
      <>
        
      <BillEntry kind="purchase" mode="" />
      </>
    );
  }
}

export default function PurchaseBillSelect(props) {
  const theme = useTheme();
  return <PurchaseBillSelectView {...props} theme={theme} />;
}
