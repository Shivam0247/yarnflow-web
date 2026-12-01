/* eslint-disable */
// PurchaseBill — converted 1:1 from the YarnFlow design (PurchaseBill.dc.html).
// Markup, styles, sample data and behaviour are identical to the design.
import { Fragment } from 'react';
import { DCLogic, useTheme } from '@/dc/runtime';
import BillEntry from '@/components/BillEntry/BillEntry';



/* ----- screen logic (same as the design) ----- */
/** Purchase bill: the old software's bill form — see BillEntry. */
class Component extends DCLogic {
  renderVals() { return { theme: this.props.theme ?? 'dark' }; }
}

/* ----- view ----- */
class PurchaseBillView extends Component {
  render() {
    const v = this.renderVals() || {};
    return (
      <>
        
      <BillEntry kind="purchase" mode="view" />
      </>
    );
  }
}

export default function PurchaseBill(props) {
  const theme = useTheme();
  return <PurchaseBillView {...props} theme={theme} />;
}
