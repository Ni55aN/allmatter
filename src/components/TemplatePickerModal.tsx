import { Button, List, Modal } from 'antd';
import { BUILTIN_TEMPLATES, type BuiltinTemplate } from '../projects/builtin-templates';

type Props = {
  open: boolean;
  onClose: () => void;
  onSelect: (template: BuiltinTemplate) => void;
};

export function TemplatePickerModal({ open, onClose, onSelect }: Props) {
  return (
    <Modal
      title="Open from template"
      open={open}
      onCancel={onClose}
      footer={null}
      destroyOnClose
    >
      <List
        itemLayout="vertical"
        dataSource={[...BUILTIN_TEMPLATES]}
        locale={{ emptyText: 'No built-in templates yet.' }}
        renderItem={(template) => (
          <List.Item
            key={template.id}
            actions={[
              <Button
                key="open"
                type="primary"
                onClick={() => {
                  onSelect(template);
                  onClose();
                }}
              >
                Open
              </Button>
            ]}
          >
            <List.Item.Meta title={template.title} description={template.description} />
          </List.Item>
        )}
      />
    </Modal>
  );
}