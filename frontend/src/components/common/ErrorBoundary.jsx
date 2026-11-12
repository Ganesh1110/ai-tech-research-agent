import React from "react"
import { Button } from "./ui"

export class ErrorBoundary extends React.Component {
  constructor(props) {
    super(props)
    this.state = { hasError: false, error: null }
  }

  static getDerivedStateFromError(error) {
    return { hasError: true, error }
  }

  componentDidCatch(error, errorInfo) {
    console.error("ErrorBoundary caught an error:", error, errorInfo)
  }

  handleReset = () => {
    this.setState({ hasError: false, error: null })
  }

  render() {
    if (this.state.hasError) {
      return (
        <div role="alert" aria-live="assertive" className="ui-error-boundary">
          <h2 className="ui-error-boundary__title">Something went wrong in this view</h2>
          <p className="ui-error-boundary__msg">
            {this.state.error?.message || "An unexpected rendering error occurred."}
          </p>
          <div>
            <Button
              variant="secondary"
              size="sm"
              onClick={this.handleReset}
              aria-label="Try recovering view"
            >
              Try Again
            </Button>
          </div>
        </div>
      )
    }

    return this.props.children
  }
}
