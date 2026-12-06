using Avalonia.Controls;
using Klive.Shell.Documents;

namespace Klive.App;

/// <summary>Asks what to do with a file's unsaved changes: Save, Don't Save or Cancel.</summary>
public partial class SaveChangesWindow : Window
{
    public SaveChangesWindow()
        : this("the file")
    {
    }

    public SaveChangesWindow(string fileName)
    {
        InitializeComponent();
        Question.Text = $"Do you want to save the changes you made to {fileName}?";
        SaveButton.Click += (_, _) => Close(SaveChoice.Save);
        DontSaveButton.Click += (_, _) => Close(SaveChoice.DontSave);
        CancelButton.Click += (_, _) => Close(SaveChoice.Cancel);
    }
}
